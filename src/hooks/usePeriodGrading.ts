import { useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { addDays, format } from "@/lib/appTime";
import { fetchPeriodScores } from "@/services/espnPeriods";
import { UserBet } from "@/types/betting";
import { gameFor, gradePeriodBet, isPeriodBet } from "@/utils/betting/periodBets";
import { toDecimalOdds } from "@/utils/betting/realOdds";

const CHECK_MS = 60_000;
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

/**
 * Settles quarter, half and period bets while the app is open. The server settles full-game
 * bets, but its score source has no scores by period.
 */
export function usePeriodGrading(bets: UserBet[], userId: string | undefined, onGraded: () => void) {
  const open = useMemo(() => bets.filter(b => b.status === "pending" && isPeriodBet(b)), [bets]);
  const key = open.map(b => b.id).join();
  const latest = useRef({ open, onGraded });
  latest.current = { open, onGraded };

  useEffect(() => {
    if (!userId || !key) return;
    let stopped = false;
    let busy = false;

    const check = async () => {
      if (busy || document.hidden) return;
      busy = true;
      let graded = 0;
      try {
        for (const league of new Set(latest.current.open.map(b => b.league!))) {
          const inLeague = latest.current.open.filter(b => b.league === league);
          const days = daysToCheck(inLeague, Date.now());
          const loaded = await Promise.allSettled(days.map(day => fetchPeriodScores(league, day)));
          const failed = loaded.find((r): r is PromiseRejectedResult => r.status === "rejected");
          if (failed) console.error(`Some ${league} scores didn't load:`, failed.reason);
          const games = loaded.flatMap(r => (r.status === "fulfilled" ? r.value : []));
          for (const bet of inLeague) {
            const game = gameFor(bet, games);
            const result = game && gradePeriodBet(bet, game);
            if (!result || stopped) continue;
            const stake = Number(bet.stake);
            const profit = result.status === "won" ? cents(stake * (toDecimalOdds(bet.odds_at_placement) - 1))
              : result.status === "lost" ? -stake : 0;
            const { data, error } = await supabase
              .from("user_bets")
              .update({
                status: result.status, result_profit: profit, settled_at: new Date().toISOString(),
                notes: [bet.notes, `Graded from the score: ${result.score}`].filter(Boolean).join(". "),
              })
              .eq("id", bet.id).eq("user_id", userId).eq("status", "pending")
              .select("id");
            if (error) throw error;
            if (!data?.length) continue; // settled somewhere else first
            graded++;
            toast.success(`Bet ${result.status}: ${bet.selection}`, {
              description: `${result.score}. ${profit < 0 ? "-" : "+"}$${Math.abs(profit).toFixed(2)}`,
            });
          }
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
