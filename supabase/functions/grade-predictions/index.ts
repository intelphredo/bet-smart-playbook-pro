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

function calculateAccuracyRating(
  projected: { home: number | null; away: number | null },
  actual: { home: number; away: number },
  predictedCorrectWinner: boolean
): number {
  let score = 0;

  // 50 points for correct winner
  if (predictedCorrectWinner) {
    score += 50;
  }

  // Up to 50 points for score accuracy
  if (projected.home !== null && projected.away !== null) {
    const projectedDiff = Math.abs(projected.home - projected.away);
    const actualDiff = Math.abs(actual.home - actual.away);
    const diffError = Math.abs(projectedDiff - actualDiff);

    // Score decreases as error increases
    const diffScore = Math.max(0, 25 - diffError * 3);

    // Also check individual score accuracy
    const homeError = Math.abs((projected.home || 0) - actual.home);
    const awayError = Math.abs((projected.away || 0) - actual.away);
    const avgError = (homeError + awayError) / 2;
    const individualScore = Math.max(0, 25 - avgError * 2);

    score += diffScore + individualScore;
  }

  return Math.round(score);
}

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
      .select("id, match_id, league, algorithm_id, prediction, confidence, projected_score_home, projected_score_away, game_start_time")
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
    const statsUpdates = new Map<string, { wins: number; total: number; confidenceSum: number }>();
    for (const pick of due) {
      const score = scores.get(pick.match_id);
      if (!score) continue;
      const result = gradeBet(
        { bet_type: "moneyline", selection: pick.prediction, league: pick.league },
        score.home, score.away, score.homeScore, score.awayScore,
      );
      if (!result) continue;

      const { data: updated, error: updateError } = await supabase
        .from("algorithm_predictions")
        .update({
          status: result,
          actual_score_home: score.homeScore,
          actual_score_away: score.awayScore,
          accuracy_rating: calculateAccuracyRating(
            { home: pick.projected_score_home, away: pick.projected_score_away },
            { home: score.homeScore, away: score.awayScore },
            result === "won",
          ),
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
      if (result === "push") continue; // a tie is neither a win nor a loss

      const stats = statsUpdates.get(pick.algorithm_id) ?? { wins: 0, total: 0, confidenceSum: 0 };
      stats.total++;
      if (result === "won") stats.wins++;
      stats.confidenceSum += pick.confidence || 0;
      statsUpdates.set(pick.algorithm_id, stats);
    }

    // Update algorithm_stats table
    for (const [algId, stats] of statsUpdates) {
      const { data: currentStats } = await supabase
        .from("algorithm_stats")
        .select("*")
        .eq("algorithm_id", algId)
        .single();

      if (currentStats) {
        const newTotal = currentStats.total_predictions + stats.total;
        const newCorrect = currentStats.correct_predictions + stats.wins;
        const newWinRate = newTotal > 0 ? (newCorrect / newTotal) * 100 : 0;

        const oldConfidenceWeight = currentStats.total_predictions * currentStats.avg_confidence;
        const newConfidenceWeight = stats.confidenceSum;
        const newAvgConfidence = newTotal > 0 ? (oldConfidenceWeight + newConfidenceWeight) / newTotal : 0;

        await supabase
          .from("algorithm_stats")
          .update({
            total_predictions: newTotal,
            correct_predictions: newCorrect,
            win_rate: Math.round(newWinRate * 100) / 100,
            avg_confidence: Math.round(newAvgConfidence * 100) / 100,
          })
          .eq("algorithm_id", algId);

        console.log(`Updated stats for algorithm ${algId}: ${newCorrect}/${newTotal} (${newWinRate.toFixed(1)}%)`);
      }
    }

    const ok = errors.length === 0;
    return json({ success: ok, data: { due: due.length, graded }, ...(ok ? {} : { errors }) }, ok ? 200 : 502);
  } catch (error) {
    console.error("Error in grade-predictions:", error);
    return json({ success: false, error: "Could not grade picks" }, 500);
  }
});
