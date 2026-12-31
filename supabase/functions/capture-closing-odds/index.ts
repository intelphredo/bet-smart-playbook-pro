import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "../_shared/rate-limiter.ts";
import { fetchWithRetry } from "../_shared/fetch-utils.ts";
import { betLine, closingLineValue, type FeedEvent, pinnaclePrice } from "../_shared/bet-math.ts";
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

/**
 * Saves Pinnacle's price for tracked bets whose games are about to start. Costs one Odds API
 * credit per league per market that has a bet due, and nothing when no bet is due.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const rateLimitResult = await checkRateLimit(req, { ...RATE_LIMITS.SCHEDULED, endpoint: "capture-closing-odds" });
  if (!rateLimitResult.allowed) return rateLimitResponse(rateLimitResult, corsHeaders);

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const now = Date.now();

    const { data, error } = await supabase
      .from("user_bets")
      .select("id, league, bet_type, selection, selection_side, line, odds_at_placement, odds_event_id, closing_captured_at")
      .eq("status", "pending")
      .not("odds_event_id", "is", null)
      .gt("game_start_time", new Date(now).toISOString())
      .lte("game_start_time", new Date(now + WINDOW_MS).toISOString());
    if (error) throw error;

    const due = (data ?? []).filter((b) =>
      SPORT_KEYS[b.league] && MARKET_KEYS[b.bet_type] &&
      (!b.closing_captured_at || Date.parse(b.closing_captured_at) < now - RECAPTURE_MS)
    );
    if (due.length === 0) return json({ success: true, due: 0, betsUpdated: 0 });

    const apiKey = Deno.env.get("ODDS_API_KEY");
    if (!apiKey) return json({ success: false, error: "Odds API key not configured" }, 500);

    let betsUpdated = 0;
    for (const league of new Set(due.map((b) => b.league as string))) {
      const bets = due.filter((b) => b.league === league);
      const markets = [...new Set(bets.map((b) => MARKET_KEYS[b.bet_type]))].join(",");
      const eventIds = [...new Set(bets.map((b) => b.odds_event_id))].join(",");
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

      for (const bet of bets) {
        const event = events.find((e) => e.id === bet.odds_event_id);
        const close = event && pinnaclePrice(event, bet);
        if (!close) continue;
        const { error: updateError } = await supabase
          .from("user_bets")
          .update({
            closing_odds: close.odds,
            closing_line: close.line,
            clv_percentage: closingLineValue(Number(bet.odds_at_placement), betLine(bet), close),
            closing_captured_at: new Date(now).toISOString(),
          })
          .eq("id", bet.id)
          .eq("status", "pending");
        if (updateError) console.error(`Saving closing price for bet ${bet.id} failed:`, updateError);
        else betsUpdated++;
      }
    }
    return json({ success: true, due: due.length, betsUpdated });
  } catch (error) {
    console.error("Error in capture-closing-odds:", error);
    return json({ success: false, error: "Could not capture closing prices" }, 500);
  }
});
