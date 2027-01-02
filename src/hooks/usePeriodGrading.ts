import { useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { addDays, format } from "@/lib/appTime";
import { fetchPeriodScores } from "@/services/espnPeriods";
import { BetStatus, UserBet } from "@/types/betting";
import { gameFor, gradePeriodBet, isPeriodBet } from "@/utils/betting/periodBets";
import { gradeParlay, legsOf, PARLAY_LEAGUES, parlayDays } from "@/utils/betting/parlays";
import { toDecimalOdds } from "@/utils/betting/realOdds";

const CHECK_MS = 30_000;
/** Parlays without leagues need every league's scores, so they are checked less often */
const WIDE_CHECK_MS = 5 * 60_000;
/** From the day before each bet, for games past midnight, to a week after it or today. */
export function daysToCheck(bets: Pick<UserBet, "placed_at">[], now: number): string[] {
  const days = new Set<string>();
  for (const bet of bets) {
    for (let i = -1; i <= 7; i++) {
      const day = addDays(bet.placed_at, i);
      if (+day <= now) days.add(format(day, "yyyyMMdd"));
    }
  }
  return [...days].sort().slice(-14);
}

const cents = (n: number) => Math.round(n * 100) / 100;

const canGradeParlay = (b: UserBet) => b.bet_type === "parlay" && legsOf(b).legs.length > 0;

/**
 * Settles parlays and quarter, half and period bets while the app is open. The server settles
 * other bets, but its score source has no scores by period.
 */
export function usePeriodGrading(bets: UserBet[], userId: string | undefined, onGraded: () => void) {
  const open = useMemo(() => bets.filter(b => b.status === "pending" && (isPeriodBet(b) || canGradeParlay(b))), [bets]);
  const key = open.map(b => b.id).join();
  const latest = useRef({ open, onGraded });
  latest.current = { open, onGraded };

  useEffect(() => {
    if (!userId || !key) return;
    let stopped = false;
    let busy = false;
    let lastWide = 0;

    const check = async () => {
      if (busy || document.hidden) return;
      busy = true;
      let graded = 0;
      try {
        const settle = async (bet: UserBet, status: BetStatus, note: string) => {
          const stake = Number(bet.stake);
          const profit = status === "won" ? cents(stake * (toDecimalOdds(bet.odds_at_placement) - 1)) : status === "lost" ? -stake : 0;
          const { data, error } = await supabase
            .from("user_bets")
            .update({
              status, result_profit: profit, settled_at: new Date().toISOString(),
              notes: [bet.notes, `Graded from the score: ${note}`].filter(Boolean).join(". "),
            })
            .eq("id", bet.id).eq("user_id", userId).eq("status", "pending")
            .select("id");
          if (error) throw error;
          if (!data?.length) return; // settled somewhere else first
          graded++;
          toast.success(`${bet.bet_type === "parlay" ? "Parlay" : "Bet"} ${status}${bet.bet_type === "parlay" ? "" : `: ${bet.selection}`}`, {
            description: `${note}. ${profit < 0 ? "-" : "+"}$${Math.abs(profit).toFixed(2)}`,
          });
        };
        const load = async (league: string, days: string[]) => {
          const loaded = await Promise.allSettled(days.map(day => fetchPeriodScores(league, day)));
          const failed = loaded.find((r): r is PromiseRejectedResult => r.status === "rejected");
          if (failed) console.error(`Some ${league} scores didn't load:`, failed.reason);
          return { games: loaded.flatMap(r => (r.status === "fulfilled" ? r.value : [])), ok: !failed };
        };

        const periodBets = latest.current.open.filter(b => b.bet_type !== "parlay");
        for (const league of new Set(periodBets.map(b => b.league!))) {
          const inLeague = periodBets.filter(b => b.league === league);
          const { games } = await load(league, daysToCheck(inLeague, Date.now()));
          for (const bet of inLeague) {
            const game = gameFor(bet, games);
            const result = game && gradePeriodBet(bet, game);
            if (result && !stopped) await settle(bet, result.status, result.score);
          }
        }

        const wide = Date.now() - lastWide >= WIDE_CHECK_MS;
        if (wide) lastWide = Date.now();
        for (const bet of latest.current.open.filter(b => b.bet_type === "parlay")) {
          const { legs } = legsOf(bet);
          if (!wide && legs.some(l => !l.league)) continue;
          const leagues = legs.every(l => l.league) ? [...new Set(legs.map(l => l.league!))] : PARLAY_LEAGUES;
          const loaded = await Promise.all(leagues.map(async l => [l, await load(l, parlayDays(bet, Date.now()))] as const));
          // With a league missing, a team could look like it has only one game when it has two
          if (loaded.some(([, r]) => !r.ok)) continue;
          const result = gradeParlay(bet, new Map(loaded.map(([l, r]) => [l, r.games])));
          if (result && !stopped) await settle(bet, result.status, result.note);
        }
      } catch (e) {
        console.error("Grading quarter and half bets failed:", e);
      } finally {
        busy = false;
        if (graded > 0) latest.current.onGraded();
      }
    };

    void check();
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [key, userId]);
}
