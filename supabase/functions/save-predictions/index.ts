import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "../_shared/rate-limiter.ts";
import { bookMoneyline, toDecimal } from "../_shared/bet-math.ts";
import { fetchMoneylines, fetchUpcomingEvents } from "../_shared/odds-api.ts";
import { ACTIVE_LEAGUES } from "../_shared/sport-keys.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Picks are saved up to this long before the start, then never changed
const WINDOW_MS = 36 * 3600_000;

const TYPICAL_SCORE: Record<string, { avg: number; variance: number }> = {
  NBA: { avg: 112, variance: 8 },
  NFL: { avg: 23, variance: 7 },
  MLB: { avg: 4.5, variance: 2 },
  NHL: { avg: 3, variance: 1.5 },
  NCAAF: { avg: 28, variance: 10 },
  NCAAB: { avg: 72, variance: 8 },
};
const HOME_ADVANTAGE: Record<string, number> = { NBA: 0.035, NFL: 0.025, MLB: 0.02, NHL: 0.03, NCAAF: 0.04, NCAAB: 0.045 };
const ML_HOME_ADVANTAGE: Record<string, number> = { NBA: 0.05, NFL: 0.045, MLB: 0.02 };

/** Turns a home win probability into a pick, its confidence and a typical score. */
function toPick(homeProb: number, league: string, minConfidence: number, maxConfidence: number) {
  const recommended: "home" | "away" = homeProb >= 0.5 ? "home" : "away";
  const confidence = Math.round(Math.max(homeProb, 1 - homeProb) * 100);
  const { avg, variance } = TYPICAL_SCORE[league] ?? { avg: 100, variance: 10 };
  const score = (side: string) => Math.round(avg + (recommended === side ? variance * 0.35 : -variance * 0.25));
  return {
    recommended,
    confidence: Math.min(maxConfidence, Math.max(minConfidence, confidence)),
    projectedHome: score("home"),
    projectedAway: score("away"),
  };
}

/** Home win probability in the price, with the book's margin taken out. */
function marketHomeProbability(homeOdds: number, awayOdds: number): number {
  const home = 1 / toDecimal(homeOdds);
  return home / (home + 1 / toDecimal(awayOdds));
}

/**
 * All three start from the market price and add a home-side adjustment. There are no team
 * records here: the server has no source for them. IDs must match the app's.
 */
const ALGORITHMS: Record<string, (homeOdds: number, awayOdds: number, league: string) => ReturnType<typeof toPick>> = {
  // Statistical Edge
  "85c48bbe-5b1a-4c1e-a0d5-e284e9e952f1": (home, away, league) =>
    toPick(marketHomeProbability(home, away) + (HOME_ADVANTAGE[league] ?? 0.03), league, 50, 85),
  // ML Power Index
  "f4ce9fdc-c41a-4a5c-9f18-5d732674c5b8": (home, away, league) =>
    toPick(marketHomeProbability(home, away) + (ML_HOME_ADVANTAGE[league] ?? 0.03), league, 50, 82),
  // Value Pick Finder: leans to the underdog when the prices are close
  "3a7e2d9b-8c5f-4b1f-9e17-7b31a4dce6c2": (home, away, league) => {
    const close = Math.abs(toDecimal(home) - toDecimal(away)) < 0.5;
    const lean = close ? (home > away ? 0.03 : -0.03) : 0;
    return toPick(marketHomeProbability(home, away) + 0.02 + lean, league, 50, 78);
  },
};

/**
 * Saves one pick per algorithm for games in the next 36 hours. Listing games is free; prices
 * cost 1 credit per league, and only when that league has a game without picks.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const rateLimitResult = await checkRateLimit(req, { ...RATE_LIMITS.SCHEDULED, endpoint: "save-predictions" });
  if (!rateLimitResult.allowed) return rateLimitResponse(rateLimitResult, corsHeaders);

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const now = Date.now();
    let games = 0;
    let saved = 0;
    const errors: string[] = [];

    for (const league of ACTIVE_LEAGUES) {
      try {
        const upcoming = await fetchUpcomingEvents(league, now, now + WINDOW_MS);
        games += upcoming.length;
        if (upcoming.length === 0) continue;

        const { data: existing, error } = await supabase
          .from("algorithm_predictions")
          .select("match_id")
          .in("match_id", upcoming.map((e) => e.id));
        if (error) throw error;
        const done = new Set((existing ?? []).map((p) => p.match_id));
        const fresh = upcoming.filter((e) => !done.has(e.id));
        if (fresh.length === 0) continue;

        const rows = [];
        for (const event of await fetchMoneylines(league, fresh.map((e) => e.id))) {
          const price = bookMoneyline(event);
          // Only priced games that haven't started and have no picks yet
          if (!price || done.has(event.id) || Date.parse(event.commence_time) <= Date.now()) continue;
          for (const [algorithmId, predict] of Object.entries(ALGORITHMS)) {
            const pick = predict(price.home, price.away, league);
            rows.push({
              match_id: event.id,
              league,
              algorithm_id: algorithmId,
              prediction: `${pick.recommended === "home" ? event.home_team : event.away_team} Win`,
              confidence: pick.confidence,
              projected_score_home: pick.projectedHome,
              projected_score_away: pick.projectedAway,
              odds_at_prediction: price[pick.recommended],
              game_start_time: event.commence_time,
              status: "pending",
              is_live_prediction: false,
              predicted_at: new Date().toISOString(),
              home_team: event.home_team,
              away_team: event.away_team,
              match_title: `${event.away_team} @ ${event.home_team}`,
            });
          }
        }
        if (rows.length === 0) continue;
        const { error: insertError } = await supabase.from("algorithm_predictions").insert(rows);
        if (insertError) throw insertError;
        saved += rows.length;
      } catch (e) {
        console.error(`Saving ${league} picks failed:`, e);
        errors.push(e instanceof Error ? e.message : `Saving ${league} picks failed`);
      }
    }

    const ok = errors.length === 0;
    return json({ success: ok, data: { games, saved }, ...(ok ? {} : { errors }) }, ok ? 200 : 502);
  } catch (error) {
    console.error("Error in save-predictions:", error);
    return json({ success: false, error: "Could not save picks" }, 500);
  }
});
