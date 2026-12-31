import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "../_shared/rate-limiter.ts";
import { fetchWithRetry } from "../_shared/fetch-utils.ts";
import { gradeBet, profitOnWin, sameTeam } from "../_shared/bet-math.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Structured logging
const log = {
  info: (msg: string, data?: Record<string, unknown>) => 
    console.log(JSON.stringify({ level: "info", msg, ...data, ts: new Date().toISOString() })),
  error: (msg: string, error?: unknown, data?: Record<string, unknown>) => 
    console.error(JSON.stringify({ 
      level: "error", msg, 
      error: error instanceof Error ? error.message : String(error),
      ...data, ts: new Date().toISOString() 
    })),
};

interface PendingBet {
  id: string;
  user_id: string;
  match_id: string;
  match_title: string;
  bet_type: string;
  selection: string;
  odds_at_placement: number;
  stake: number;
  league?: string;
  selection_side?: string | null;
  line?: number | null;
  odds_event_id?: string | null;
  home_team?: string | null;
  away_team?: string | null;
  game_start_time?: string | null;
  graded_at?: string | null;
}

interface ESPNGame {
  id: string;
  status: {
    type: {
      completed: boolean;
      state: string;
    };
  };
  competitions: Array<{
    competitors: Array<{
      homeAway: string;
      winner?: boolean;
      score: string;
      team: {
        displayName: string;
        abbreviation: string;
      };
    }>;
  }>;
}

const ESPN_SPORT_MAP: Record<string, { sport: string; league: string }> = {
  NFL: { sport: "football", league: "nfl" },
  NBA: { sport: "basketball", league: "nba" },
  MLB: { sport: "baseball", league: "mlb" },
  NHL: { sport: "hockey", league: "nhl" },
  NCAAF: { sport: "football", league: "college-football" },
  NCAAB: { sport: "basketball", league: "mens-college-basketball" },
  WNBA: { sport: "basketball", league: "wnba" },
  SOCCER: { sport: "soccer", league: "eng.1" },
  EPL: { sport: "soccer", league: "eng.1" },
  LA_LIGA: { sport: "soccer", league: "esp.1" },
  SERIE_A: { sport: "soccer", league: "ita.1" },
  BUNDESLIGA: { sport: "soccer", league: "ger.1" },
  LIGUE_1: { sport: "soccer", league: "fra.1" },
  MLS: { sport: "soccer", league: "usa.1" },
  CHAMPIONS_LEAGUE: { sport: "soccer", league: "uefa.champions" },
};

// ESPN lists only ranked college teams unless a group is named
const ESPN_GROUPS: Record<string, string> = { NCAAF: "&groups=80", NCAAB: "&groups=50" };

/** Bets tracked from the odds feed carry its game id, so find the ESPN game by date and teams. */
async function findESPNGame(bet: PendingBet): Promise<ESPNGame | null> {
  const config = ESPN_SPORT_MAP[bet.league ?? ""];
  if (!config || !bet.home_team || !bet.away_team || !bet.game_start_time) return null;
  // ESPN files games under the US Eastern date
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" })
    .format(new Date(bet.game_start_time)).replace(/-/g, "");
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/${config.sport}/${config.league}/scoreboard?dates=${day}&limit=400${ESPN_GROUPS[bet.league ?? ""] ?? ""}`;
    const response = await fetchWithRetry(url, { timeout: 10000 }, { maxRetries: 1 });
    if (!response.ok) return null;
    const { events = [] } = await response.json();
    const found = events.filter((e: any) => {
      const teams = e.competitions?.[0]?.competitors ?? [];
      const name = (side: string) => teams.find((t: any) => t.homeAway === side)?.team?.displayName ?? "";
      const gap = Math.abs(Date.parse(e.date) - Date.parse(bet.game_start_time!));
      return gap < 6 * 3600_000 && sameTeam(name("home"), bet.home_team!) && sameTeam(name("away"), bet.away_team!);
    });
    // A doubleheader can match twice; leave those for the user rather than guess
    return found.length === 1 ? { id: found[0].id, status: found[0].status, competitions: found[0].competitions } : null;
  } catch (error) {
    console.error(`ESPN lookup failed for bet ${bet.id}:`, error);
    return null;
  }
}

async function fetchESPNGame(matchId: string, league: string): Promise<ESPNGame | null> {
  const sportConfig = ESPN_SPORT_MAP[league];
  if (!sportConfig) return null;
  
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/${sportConfig.sport}/${sportConfig.league}/summary?event=${matchId}`;
    const response = await fetchWithRetry(url, { timeout: 10000 }, { maxRetries: 1 });
    
    if (!response.ok) {
      console.log(`ESPN API returned ${response.status} for match ${matchId}`);
      return null;
    }
    
    const data = await response.json();
    return data.header?.competitions?.[0] ? {
      id: matchId,
      status: data.header.competitions[0].status,
      competitions: [data.header.competitions[0]]
    } : null;
  } catch (error) {
    console.error(`Error fetching ESPN game ${matchId}:`, error);
    return null;
  }
}

function determineOutcome(
  bet: PendingBet,
  game: ESPNGame
): { status: "won" | "lost" | "push"; resultProfit: number } | null {
  const teams = game.competitions[0]?.competitors;
  const home = teams?.find(c => c.homeAway === "home");
  const away = teams?.find(c => c.homeAway === "away");
  if (!home || !away) return null;

  const status = gradeBet(
    bet, home.team.displayName, away.team.displayName, parseInt(home.score, 10), parseInt(away.score, 10)
  );
  if (!status) return null;
  const resultProfit = status === "won"
    ? profitOnWin(Number(bet.stake), Number(bet.odds_at_placement))
    : status === "lost" ? -Number(bet.stake) : 0;
  return { status, resultProfit };
}

async function gradeSharpPredictions(
  supabase: any,
  game: ESPNGame,
  matchId: string
): Promise<number> {
  const competition = game.competitions[0];
  if (!competition?.competitors) return 0;

  const homeTeam = competition.competitors.find(c => c.homeAway === "home");
  const awayTeam = competition.competitors.find(c => c.homeAway === "away");
  
  if (!homeTeam || !awayTeam) return 0;

  const homeScore = parseInt(homeTeam.score, 10);
  const awayScore = parseInt(awayTeam.score, 10);

  const { data: predictions, error } = await supabase
    .from("sharp_money_predictions")
    .select("*")
    .eq("match_id", matchId)
    .eq("game_result", "pending");

  if (error || !predictions || predictions.length === 0) {
    return 0;
  }

  let gradedCount = 0;
  const updates: any[] = [];

  for (const pred of predictions) {
    let result = "pending";
    const scoreDiff = homeScore - awayScore;

    if (pred.market_type === "spread") {
      if (pred.sharp_side === "home") {
        const adjustedDiff = scoreDiff + (pred.detection_line || 0);
        result = adjustedDiff > 0 ? "won" : adjustedDiff < 0 ? "lost" : "push";
      } else {
        const adjustedDiff = -scoreDiff + (pred.detection_line || 0);
        result = adjustedDiff > 0 ? "won" : adjustedDiff < 0 ? "lost" : "push";
      }
    } else if (pred.market_type === "moneyline") {
      if (pred.sharp_side === "home") {
        result = scoreDiff > 0 ? "won" : scoreDiff < 0 ? "lost" : "push";
      } else {
        result = scoreDiff < 0 ? "won" : scoreDiff > 0 ? "lost" : "push";
      }
    } else if (pred.market_type === "total") {
      const totalScore = homeScore + awayScore;
      const line = pred.detection_line || 0;
      if (pred.sharp_side === "over") {
        result = totalScore > line ? "won" : totalScore < line ? "lost" : "push";
      } else {
        result = totalScore < line ? "won" : totalScore > line ? "lost" : "push";
      }
    }

    if (result !== "pending") {
      updates.push({
        id: pred.id,
        game_result: result,
        actual_score_home: homeScore,
        actual_score_away: awayScore,
        result_verified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
  }

  // Batch update sharp predictions using Promise.allSettled
  if (updates.length > 0) {
    const results = await Promise.allSettled(
      updates.map(update =>
        supabase
          .from("sharp_money_predictions")
          .update({
            game_result: update.game_result,
            actual_score_home: update.actual_score_home,
            actual_score_away: update.actual_score_away,
            result_verified_at: update.result_verified_at,
            updated_at: update.updated_at,
          })
          .eq("id", update.id)
          .eq("game_result", "pending")
          .then(({ error }) => {
            if (!error) gradedCount++;
            return { id: update.id, error };
          })
      )
    );
    log.info(`Batch graded ${gradedCount}/${updates.length} sharp predictions`, { matchId });
  }

  return gradedCount;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Rate limiting
  const rateLimitResult = await checkRateLimit(req, {
    ...RATE_LIMITS.SCHEDULED,
    endpoint: "grade-bets",
  });
  if (!rateLimitResult.allowed) {
    return rateLimitResponse(rateLimitResult, corsHeaders);
  }

  const startTime = Date.now();
  
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    
    if (!supabaseUrl || !supabaseServiceKey) {
      log.error("Missing environment variables");
      return new Response(
        JSON.stringify({ success: false, error: { code: "CONFIG_ERROR", message: "Missing configuration" } }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    log.info("Starting bet grading process");

    const { data: pendingBets, error: betsError } = await supabase
      .from("user_bets")
      .select("id, user_id, match_id, match_title, bet_type, selection, odds_at_placement, stake, league, graded_at, selection_side, line, odds_event_id, home_team, away_team, game_start_time")
      .eq("status", "pending")
      .is("graded_at", null)
      // Bets typed in by hand have no game id; their owner settles them
      .not("match_id", "like", "manual-%")
      .or(`game_start_time.is.null,game_start_time.lt.${new Date().toISOString()}`)
      .order("placed_at", { ascending: true })
      .limit(200);

    if (betsError) {
      log.error("Error fetching pending bets", betsError);
      throw betsError;
    }

    const { data: pendingSharpPredictions, error: sharpError } = await supabase
      .from("sharp_money_predictions")
      .select("match_id, league")
      .eq("game_result", "pending")
      .limit(100);

    if (sharpError) {
      log.error("Error fetching pending sharp predictions", sharpError);
    }

    const matchIdsToCheck = new Set<string>();
    const matchLeagues = new Map<string, string>();

    const feedBets = ((pendingBets || []) as PendingBet[]).filter(b => b.odds_event_id && b.odds_event_id === b.match_id);
    pendingBets?.forEach((bet: PendingBet) => {
      if (feedBets.some(b => b.id === bet.id)) return;
      matchIdsToCheck.add(bet.match_id);
      matchLeagues.set(bet.match_id, bet.league || "NFL");
    });

    pendingSharpPredictions?.forEach((pred: { match_id: string; league: string }) => {
      matchIdsToCheck.add(pred.match_id);
      if (!matchLeagues.has(pred.match_id)) {
        matchLeagues.set(pred.match_id, pred.league || "NFL");
      }
    });

    if (matchIdsToCheck.size === 0 && feedBets.length === 0) {
      log.info("No pending bets or sharp predictions found");
      return new Response(
        JSON.stringify({ success: true, data: { message: "No pending items to grade", graded: 0 } }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    log.info(`Checking ${matchIdsToCheck.size} matches for completed games`);

    let gradedBetsCount = 0;
    let gradedSharpCount = 0;
    const alertsToCreate: any[] = [];
    const completedGames = new Map<string, ESPNGame>();

    // Fetch games in parallel batches of 5 to avoid overwhelming ESPN
    const matchIds = Array.from(matchIdsToCheck);
    const BATCH_SIZE = 5;
    for (let i = 0; i < matchIds.length; i += BATCH_SIZE) {
      const batch = matchIds.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.allSettled(
        batch.map(matchId => {
          const league = matchLeagues.get(matchId) || "NFL";
          return fetchESPNGame(matchId, league).then(game => ({ matchId, game }));
        })
      );

      for (const result of batchResults) {
        if (result.status !== "fulfilled" || !result.value.game) continue;
        const { matchId, game } = result.value;
        if (!game.status?.type?.completed) continue;

        completedGames.set(matchId, game);
        const sharpGraded = await gradeSharpPredictions(supabase, game, matchId);
        gradedSharpCount += sharpGraded;
      }
    }

    const lookedUp = new Set<string>();
    for (const bet of feedBets) {
      if (lookedUp.has(bet.match_id)) continue;
      lookedUp.add(bet.match_id);
      const game = await findESPNGame(bet);
      if (game?.status?.type?.completed) completedGames.set(bet.match_id, game);
    }

    // Determine outcomes for all user bets first (no I/O)
    const betUpdates: Array<{
      bet: PendingBet;
      outcome: { status: "won" | "lost" | "push"; resultProfit: number };
    }> = [];

    for (const bet of (pendingBets || []) as PendingBet[]) {
      const game = completedGames.get(bet.match_id);
      if (!game) continue;

      const outcome = determineOutcome(bet, game);

      if (!outcome) {
        console.log(`Could not determine outcome for bet ${bet.id}`);
        continue;
      }
      betUpdates.push({ bet, outcome });
    }

    // Batch write all bet updates in parallel
    if (betUpdates.length > 0) {
      const now = new Date().toISOString();
      const updateResults = await Promise.allSettled(
        betUpdates.map(({ bet, outcome }) =>
          supabase
            .from("user_bets")
            .update({
              status: outcome.status,
              result_profit: outcome.resultProfit,
              settled_at: now,
              graded_at: now,
              updated_at: now,
            })
            .eq("id", bet.id)
            .is("graded_at", null)
            .then(({ error }) => ({ betId: bet.id, error }))
        )
      );

      for (let i = 0; i < updateResults.length; i++) {
        const result = updateResults[i];
        if (result.status !== "fulfilled" || result.value.error) {
          log.error(`Error updating bet`, result.status === "fulfilled" ? result.value.error : result.reason);
          continue;
        }

        gradedBetsCount++;
        const { bet, outcome } = betUpdates[i];
        const emoji = outcome.status === "won" ? "🎉" : outcome.status === "lost" ? "😔" : "↔️";
        const profitText = outcome.resultProfit > 0
          ? `+$${outcome.resultProfit.toFixed(2)}`
          : outcome.resultProfit < 0
            ? `-$${Math.abs(outcome.resultProfit).toFixed(2)}`
            : "$0.00";

        alertsToCreate.push({
          user_id: bet.user_id,
          type: "bet_result",
          title: `Bet ${outcome.status.charAt(0).toUpperCase() + outcome.status.slice(1)}! ${emoji}`,
          message: `${bet.match_title}: Your ${bet.bet_type} bet on "${bet.selection}" ${outcome.status}. ${profitText}`,
          match_id: bet.match_id,
          bet_id: bet.id,
          metadata: {
            status: outcome.status,
            profit: outcome.resultProfit,
            bet_type: bet.bet_type,
            selection: bet.selection,
          },
        });
      }
      log.info(`Batch graded ${gradedBetsCount}/${betUpdates.length} user bets`);
    }

    if (alertsToCreate.length > 0) {
      const { error: alertError } = await supabase
        .from("user_alerts")
        .insert(alertsToCreate);
      
      if (alertError) {
        log.error("Error creating alerts", alertError);
      } else {
        log.info(`Created ${alertsToCreate.length} bet result alerts`);
      }
    }

    const duration = Date.now() - startTime;
    log.info(`Bet grading completed`, { 
      gradedBetsCount, 
      gradedSharpCount,
      alertsCreated: alertsToCreate.length, 
      durationMs: duration 
    });

    return new Response(
      JSON.stringify({ 
        success: true, 
        data: {
          betsGraded: gradedBetsCount,
          sharpPredictionsGraded: gradedSharpCount,
          alerts_created: alertsToCreate.length,
          duration_ms: duration
        }
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    const duration = Date.now() - startTime;
    log.error("Bet grading failed", error, { durationMs: duration });
    return new Response(
      JSON.stringify({ success: false, error: { message: error.message, duration_ms: duration } }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
