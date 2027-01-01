import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "../_shared/rate-limiter.ts";
import { type FinalScore, gradeBet, mayBeFinal, profitOnWin } from "../_shared/bet-math.ts";
import { fetchFinalScores } from "../_shared/odds-api.ts";
import { sendResultAlerts } from "../_shared/push-store.ts";
import { SPORT_KEYS } from "../_shared/sport-keys.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/**
 * Settles tracked bets from The Odds API's final scores. Costs 2 credits per league with a
 * game that may have ended, and nothing otherwise. Bets without a game id are left for
 * their owner to settle.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const rateLimitResult = await checkRateLimit(req, { ...RATE_LIMITS.SCHEDULED, endpoint: "grade-bets" });
  if (!rateLimitResult.allowed) return rateLimitResponse(rateLimitResult, corsHeaders);

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const now = Date.now();

    const { data, error } = await supabase
      .from("user_bets")
      .select("id, user_id, match_id, match_title, bet_type, selection, odds_at_placement, stake, league, selection_side, line, odds_event_id, game_start_time")
      .eq("status", "pending")
      .is("graded_at", null)
      .not("odds_event_id", "is", null)
      .lt("game_start_time", new Date(now).toISOString())
      .order("game_start_time", { ascending: false })
      .limit(500);
    if (error) throw error;

    const due = (data ?? []).filter((b) => SPORT_KEYS[b.league] && mayBeFinal(b.game_start_time, b.league, now));
    const scores = new Map<string, FinalScore>();
    const errors: string[] = [];
    for (const league of new Set(due.map((b) => b.league as string))) {
      const ids = [...new Set(due.filter((b) => b.league === league).map((b) => b.odds_event_id as string))];
      try {
        for (const [id, score] of await fetchFinalScores(league, ids)) scores.set(id, score);
      } catch (e) {
        console.error("Fetching scores failed:", e);
        errors.push(e instanceof Error ? e.message : String(e));
      }
    }

    let betsGraded = 0;
    const alerts: Record<string, unknown>[] = [];
    for (const bet of due) {
      const score = scores.get(bet.odds_event_id);
      const status = score && gradeBet(bet, score.home, score.away, score.homeScore, score.awayScore);
      if (!status) continue;

      const stake = Number(bet.stake);
      const profit = status === "won" ? profitOnWin(stake, Number(bet.odds_at_placement)) : status === "lost" ? -stake : 0;
      const settledAt = new Date(now).toISOString();
      const { data: updated, error: updateError } = await supabase
        .from("user_bets")
        .update({ status, result_profit: profit, settled_at: settledAt, graded_at: settledAt, updated_at: settledAt })
        .eq("id", bet.id)
        .eq("status", "pending")
        .select("id");
      if (updateError) {
        console.error(`Settling bet ${bet.id} failed:`, updateError);
        errors.push("A bet could not be saved");
        continue;
      }
      if (!updated?.length) continue; // its owner settled it first

      betsGraded++;
      const amount = profit > 0 ? `+$${profit.toFixed(2)}` : profit < 0 ? `-$${Math.abs(profit).toFixed(2)}` : "$0.00";
      alerts.push({
        user_id: bet.user_id,
        type: "bet_result",
        title: `Bet ${status}`,
        message: `${bet.match_title}: ${bet.selection} ${status}. ${amount}`,
        match_id: bet.match_id,
        bet_id: bet.id,
        metadata: { status, profit, bet_type: bet.bet_type, selection: bet.selection },
      });
    }

    if (alerts.length > 0) {
      const { error: alertError } = await supabase.from("user_alerts").insert(alerts);
      if (alertError) console.error("Creating alerts failed:", alertError);
      await sendResultAlerts(supabase, alerts as Parameters<typeof sendResultAlerts>[1])
        .catch((e) => console.error("Sending alerts failed:", e));
    }

    const ok = errors.length === 0;
    return json({ success: ok, data: { due: due.length, betsGraded, alerts_created: alerts.length }, ...(ok ? {} : { errors }) }, ok ? 200 : 502);
  } catch (error) {
    console.error("Error in grade-bets:", error);
    return json({ success: false, error: "Could not grade bets" }, 500);
  }
});
