import { UserBet } from "@/types/betting";

/** Bets placed in the last `days` days. Null keeps them all. */
export function betsSince<T extends Pick<UserBet, "placed_at">>(bets: T[], days: number | null, now = Date.now()): T[] {
  if (days === null) return bets;
  const from = now - days * 24 * 60 * 60 * 1000;
  return bets.filter(b => Date.parse(b.placed_at) >= from);
}

/** Results from graded bets only. Rates are null until there is something to divide by. */
export function summarizeBets(bets: Pick<UserBet, "status" | "stake" | "result_profit">[]) {
  const graded = bets.filter(b => b.status === "won" || b.status === "lost" || b.status === "push");
  const wins = graded.filter(b => b.status === "won").length;
  const losses = graded.filter(b => b.status === "lost").length;
  const staked = graded.reduce((sum, b) => sum + Number(b.stake), 0);
  const profit = graded.reduce((sum, b) => sum + Number(b.result_profit ?? 0), 0);
  return {
    graded: graded.length,
    pending: bets.filter(b => b.status === "pending").length,
    wins,
    losses,
    staked,
    profit,
    winRate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : null,
    roi: staked > 0 ? (profit / staked) * 100 : null,
  };
}
