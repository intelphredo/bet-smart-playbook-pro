import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "../_shared/rate-limiter.ts";
import { fetchWithRetry } from "../_shared/fetch-utils.ts";
import { betLine, closingLineValue, type FeedEvent, PICK_ALGORITHM_ID, pinnaclePrice } from "../_shared/bet-math.ts";
import { SPORT_KEYS } from "../_shared/sport-keys.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// The cron job runs every 10 minutes, so a 15 minute window means the last price saved is
// from the final 10 minutes before the start.
const WINDOW_MS = 15 * 60_000;
const RECAPTURE_MS = 5 * 60_000;
const MARKET_KEYS: Record<string, string> = { moneyline: "h2h", spread: "spreads", total: "totals" };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

interface Due {
  table: "user_bets" | "algorithm_predictions";
  id: string;
  league: string;
  bet_type: string;
  selection: string;
  selection_side: string | null;
  line: number | null;
  odds: number;
  eventId: string;
  closing_captured_at: string | null;
}

/**
 * Saves Pinnacle's price for tracked bets and EdgeIQ's own picks whose games are about to
 * start. Costs one Odds API credit per league per market that has one due, and nothing otherwise.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const rateLimitResult = await checkRateLimit(req, { ...RATE_LIMITS.SCHEDULED, endpoint: "capture-closing-odds" });
  if (!rateLimitResult.allowed) return rateLimitResponse(rateLimitResult, corsHeaders);

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const now = Date.now();
    const from = new Date(now).toISOString();
    const to = new Date(now + WINDOW_MS).toISOString();

    const [bets, picks] = await Promise.all([
      supabase
        .from("user_bets")
        .select("id, league, bet_type, selection, selection_side, line, odds:odds_at_placement, eventId:odds_event_id, closing_captured_at")
        .eq("status", "pending").not("odds_event_id", "is", null)
        .gt("game_start_time", from).lte("game_start_time", to),
      supabase
        .from("algorithm_predictions")
        .select("id, league, bet_type, selection:prediction, selection_side, line, odds:odds_at_prediction, eventId:match_id, closing_captured_at")
        .eq("status", "pending").eq("algorithm_id", PICK_ALGORITHM_ID)
        .gt("game_start_time", from).lte("game_start_time", to),
    ]);
    if (bets.error) throw bets.error;
    // A problem with the picks must not stop people's own bets from getting a closing price
    if (picks.error) console.error("Reading picks failed:", picks.error);

    const due = [
      ...(bets.data ?? []).map((b) => ({ ...b, table: "user_bets" })),
      ...(picks.data ?? []).map((p) => ({ ...p, table: "algorithm_predictions" })),
    ].filter((b) =>
      SPORT_KEYS[b.league] && MARKET_KEYS[b.bet_type] &&
      (!b.closing_captured_at || Date.parse(b.closing_captured_at) < now - RECAPTURE_MS)
    ) as Due[];
    if (due.length === 0) return json({ success: true, due: 0, betsUpdated: 0 });

    const apiKey = Deno.env.get("ODDS_API_KEY");
    if (!apiKey) return json({ success: false, error: "Odds API key not configured" }, 500);

    let betsUpdated = 0;
    for (const league of new Set(due.map((b) => b.league))) {
      const inLeague = due.filter((b) => b.league === league);
      const markets = [...new Set(inLeague.map((b) => MARKET_KEYS[b.bet_type]))].join(",");
      const eventIds = [...new Set(inLeague.map((b) => b.eventId))].join(",");
      const response = await fetchWithRetry(
        `https://api.the-odds-api.com/v4/sports/${SPORT_KEYS[league]}/odds?apiKey=${apiKey}&bookmakers=pinnacle&markets=${markets}&eventIds=${eventIds}&oddsFormat=american`,
        { timeout: 15000 },
        { maxRetries: 1 },
      );
      if (!response.ok) {
        console.error(`Closing prices for ${league} failed: ${response.status}`);
        continue;
      }
      const events: FeedEvent[] = await response.json();

      for (const bet of inLeague) {
        const event = events.find((e) => e.id === bet.eventId);
        const close = event && pinnaclePrice(event, bet);
        if (!close) continue;
        const { error: updateError } = await supabase
          .from(bet.table)
          .update({
            closing_odds: close.odds,
            closing_line: close.line,
            clv_percentage: closingLineValue(Number(bet.odds), betLine(bet), close),
            closing_captured_at: new Date(now).toISOString(),
          })
          .eq("id", bet.id)
          .eq("status", "pending");
        if (updateError) console.error(`Saving a closing price in ${bet.table} failed:`, updateError);
        else betsUpdated++;
      }
    }
    return json({ success: true, due: due.length, betsUpdated });
  } catch (error) {
    console.error("Error in capture-closing-odds:", error);
    return json({ success: false, error: "Could not capture closing prices" }, 500);
  }
});
