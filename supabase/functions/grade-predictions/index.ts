import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "../_shared/rate-limiter.ts";
import { type FinalScore, gradeBet, mayBeFinal } from "../_shared/bet-math.ts";
import { fetchFinalScores } from "../_shared/odds-api.ts";
import { SPORT_KEYS } from "../_shared/sport-keys.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/**
 * Grades saved picks from The Odds API's final scores. Costs 2 credits per league with a
 * game that may have ended, and nothing otherwise.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const rateLimitResult = await checkRateLimit(req, { ...RATE_LIMITS.SCHEDULED, endpoint: "grade-predictions" });
  if (!rateLimitResult.allowed) return rateLimitResponse(rateLimitResult, corsHeaders);

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const now = Date.now();

    const { data, error } = await supabase
      .from("algorithm_predictions")
      .select("id, match_id, league, prediction, bet_type, selection_side, line, game_start_time")
      .eq("status", "pending")
      .lt("game_start_time", new Date(now).toISOString())
      .order("game_start_time", { ascending: false })
      .limit(1000);
    if (error) throw error;

    const due = (data ?? []).filter((p) => SPORT_KEYS[p.league] && mayBeFinal(p.game_start_time, p.league, now));
    const scores = new Map<string, FinalScore>();
    const errors: string[] = [];
    for (const league of new Set(due.map((p) => p.league as string))) {
      const ids = [...new Set(due.filter((p) => p.league === league).map((p) => p.match_id as string))];
      try {
        for (const [id, score] of await fetchFinalScores(league, ids)) scores.set(id, score);
      } catch (e) {
        console.error("Fetching scores failed:", e);
        errors.push(e instanceof Error ? e.message : String(e));
      }
    }

    let graded = 0;
    for (const pick of due) {
      const score = scores.get(pick.match_id);
      if (!score) continue;
      const result = gradeBet(
        // Picks from before bet_type was saved are all moneylines
        {
          bet_type: pick.bet_type ?? "moneyline", selection: pick.prediction,
          selection_side: pick.selection_side, line: pick.line, league: pick.league,
        },
        score.home, score.away, score.homeScore, score.awayScore,
      );
      if (!result) continue;

      const { data: updated, error: updateError } = await supabase
        .from("algorithm_predictions")
        .update({
          status: result,
          actual_score_home: score.homeScore,
          actual_score_away: score.awayScore,
          result_updated_at: new Date(now).toISOString(),
        })
        .eq("id", pick.id)
        .eq("status", "pending")
        .select("id");
      if (updateError) {
        console.error(`Grading pick ${pick.id} failed:`, updateError);
        errors.push("A pick could not be saved");
        continue;
      }
      if (!updated?.length) continue;
      graded++;
    }

    const ok = errors.length === 0;
    return json({ success: ok, data: { due: due.length, graded }, ...(ok ? {} : { errors }) }, ok ? 200 : 502);
  } catch (error) {
    console.error("Error in grade-predictions:", error);
    return json({ success: false, error: "Could not grade picks" }, 500);
  }
});
