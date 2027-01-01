import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "../_shared/rate-limiter.ts";
import { findPick, PICK_ALGORITHM_ID } from "../_shared/bet-math.ts";
import { saveEdges } from "../_shared/edge-store.ts";
import { fetchPrices, fetchUpcomingEvents } from "../_shared/odds-api.ts";
import { sendPriceAlerts } from "../_shared/push-store.ts";
import { ACTIVE_LEAGUES } from "../_shared/sport-keys.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const WINDOW_MS = 36 * 3600_000;
// Each run spends credits, so a repeat call within this time does nothing
const MIN_GAP_MS = 10 * 60_000;
let lastRun = 0;

/**
 * Looks for prices that beat Pinnacle and saves at most one pick per game. A saved pick is
 * never changed or removed, win or lose. Most games have no such price, so most get no pick.
 * Costs 3 credits per league that has a game in the next 36 hours.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const rateLimitResult = await checkRateLimit(req, { ...RATE_LIMITS.SCHEDULED, endpoint: "save-predictions" });
  if (!rateLimitResult.allowed) return rateLimitResponse(rateLimitResult, corsHeaders);

  const started = Date.now();
  if (started - lastRun < MIN_GAP_MS) return json({ success: true, data: { games: 0, saved: 0, skipped: "ran recently" } });
  lastRun = started;

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    let games = 0;
    let saved = 0;
    let alerted = 0;
    let edges = 0;
    const errors: string[] = [];

    for (const league of ACTIVE_LEAGUES) {
      try {
        const from = Date.now();
        // Listing games is free, so a league with none costs nothing
        if ((await fetchUpcomingEvents(league, from, from + WINDOW_MS)).length === 0) continue;
        const events = await fetchPrices(league, from, from + WINDOW_MS);
        games += events.length;
        // Right away, while the price is fresh. Trouble with alerts must not stop the picks.
        alerted += await sendPriceAlerts(supabase, events, league).catch((e) => {
          console.error(`Alerts for ${league} failed:`, e);
          return 0;
        });
        // For learning which edges are real. Trouble here must not stop the picks either.
        edges += await saveEdges(supabase, events, league).catch((e) => {
          console.error(`Logging ${league} edges failed:`, e);
          return 0;
        });

        const rows = events.flatMap((event) => {
          const now = Date.now();
          const pick = findPick(event, now, league);
          if (!pick) return [];
          return [{
            match_id: event.id,
            league,
            algorithm_id: PICK_ALGORITHM_ID,
            prediction: pick.selection,
            bet_type: pick.betType,
            selection_side: pick.side,
            line: pick.line,
            sportsbook: pick.book,
            odds_at_prediction: pick.odds,
            fair_probability: pick.fairProbability,
            edge_percent: pick.edgePercent,
            confidence: Math.round(pick.fairProbability * 100),
            game_start_time: event.commence_time,
            status: "pending",
            is_live_prediction: false,
            predicted_at: new Date(now).toISOString(),
            home_team: event.home_team,
            away_team: event.away_team,
            match_title: `${event.away_team} @ ${event.home_team}`,
          }];
        });
        if (rows.length === 0) continue;

        const { data: existing, error } = await supabase
          .from("algorithm_predictions")
          .select("match_id")
          .eq("algorithm_id", PICK_ALGORITHM_ID)
          .in("match_id", rows.map((r) => r.match_id));
        if (error) throw error;
        const done = new Set((existing ?? []).map((p) => p.match_id));

        // One by one: the unique index may refuse a game that an overlapping run just saved
        for (const row of rows.filter((r) => !done.has(r.match_id))) {
          const { error: insertError } = await supabase.from("algorithm_predictions").insert(row);
          if (!insertError) saved++;
          else if (insertError.code !== "23505") throw insertError;
        }
      } catch (e) {
        console.error(`Saving ${league} picks failed:`, e);
        errors.push(e instanceof Error ? e.message : `Saving ${league} picks failed`);
      }
    }

    const ok = errors.length === 0;
    return json({ success: ok, data: { games, saved, alerted, edges }, ...(ok ? {} : { errors }) }, ok ? 200 : 502);
  } catch (error) {
    console.error("Error in save-predictions:", error);
    return json({ success: false, error: "Could not save picks" }, 500);
  }
});
