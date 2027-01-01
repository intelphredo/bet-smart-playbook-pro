import { toDecimalOdds } from "@/utils/betting/realOdds";

/** Saved by the save-predictions function. Everything before it belongs to the retired models. */
export const PICK_ALGORITHM_ID = "price-edge-v1";

/** Below this, luck decides the profit and the page says so. */
export const MIN_PICKS_TO_JUDGE = 200;

export interface RecordedPick {
  status: string;
  odds_at_prediction: number | null;
  clv_percentage?: number | null;
}

/** Profit in units at the saved price, betting one unit each. Null while open or without a price. */
export function pickProfit(pick: RecordedPick): number | null {
  if (!pick.odds_at_prediction) return null;
  if (pick.status === "won") return toDecimalOdds(pick.odds_at_prediction) - 1;
  if (pick.status === "lost") return -1;
  return pick.status === "push" ? 0 : null;
}

export function summarizePicks(picks: RecordedPick[]) {
  const profits = picks.map(pickProfit).filter((p): p is number => p !== null);
  const graded = profits.length;
  const units = profits.reduce((sum, p) => sum + p, 0);
  const wins = picks.filter(p => p.status === "won" && pickProfit(p) !== null).length;
  const losses = picks.filter(p => p.status === "lost" && pickProfit(p) !== null).length;
  const roi = graded > 0 ? (units / graded) * 100 : null;

  // 95% range for the true return, from how much these results vary
  let range: [number, number] | null = null;
  if (graded >= 30 && roi !== null) {
    const mean = units / graded;
    const variance = profits.reduce((sum, p) => sum + (p - mean) ** 2, 0) / (graded - 1);
    const margin = 1.96 * Math.sqrt(variance / graded) * 100;
    range = [roi - margin, roi + margin];
  }

  const clv = picks.map(p => p.clv_percentage).filter((c): c is number => c !== null && c !== undefined).map(Number);
  // The win rate at which these prices neither make nor lose money
  const decided = picks.filter(p => (p.status === "won" || p.status === "lost") && p.odds_at_prediction);
  const breakEven = decided.length > 0
    ? (decided.reduce((sum, p) => sum + 1 / toDecimalOdds(p.odds_at_prediction), 0) / decided.length) * 100 : null;

  return {
    open: picks.filter(p => p.status === "pending").length,
    graded, wins, losses, pushes: graded - wins - losses, units, roi, range,
    winRate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : null,
    breakEven,
    clvCount: clv.length,
    averageClv: clv.length > 0 ? clv.reduce((a, b) => a + b, 0) / clv.length : null,
    beatClose: clv.filter(c => c > 0).length,
  };
}

export type PickSummary = ReturnType<typeof summarizePicks>;

/** What the record does and doesn't prove, in one sentence. */
export function recordVerdict(s: PickSummary): string {
  if (s.graded === 0) return "No results yet, so there is nothing to judge.";
  if (s.graded < MIN_PICKS_TO_JUDGE || !s.range) {
    return `Too early to judge. ${s.graded} ${s.graded === 1 ? "result is" : "results are"} mostly luck; it takes ${MIN_PICKS_TO_JUDGE} or more to mean much.`;
  }
  if (s.range[0] > 0) return "Profitable beyond what luck would usually explain. That can still change.";
  if (s.range[1] < 0) return "Losing by more than bad luck would usually explain. Don't follow these picks.";
  return "Results so far could still be luck, good or bad.";
}
