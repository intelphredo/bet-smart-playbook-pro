/** Maths for the calculators page. Prices are decimal odds. */
import { devigMultiplicative, fairProbabilities } from "./sharpLine";

/** Typed American (+120, -150) or decimal (2.2) odds as decimal. Null when it isn't a price. */
export function parseOdds(text: string): number | null {
  const cleaned = text.trim().replace(/−/g, "-");
  if (!/^[+-]?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (n >= 100) return n / 100 + 1;
  if (n <= -100) return 100 / Math.abs(n) + 1;
  return n > 1 && !/^[+-]/.test(cleaned) ? n : null;
}

/** Book margin and fair prices for a two-way market. */
export function noVig(a: number, b: number) {
  // Rejects prices that can't be two sides of one market
  if (!fairProbabilities([a, b])) return null;
  const fair = devigMultiplicative([a, b]);
  return {
    marginPercent: (1 / a + 1 / b - 1) * 100,
    probabilities: fair as [number, number],
    fairOdds: [1 / fair[0], 1 / fair[1]] as [number, number],
  };
}

/** Expected profit and a quarter-Kelly stake for a price, given the true chance of winning (0 to 1). */
export function evAndStake(odds: number, probability: number, bankroll: number, kellyFraction = 0.25) {
  if (!(odds > 1) || !(probability > 0 && probability < 1)) return null;
  const ev = probability * odds - 1;
  const kelly = Math.max(0, ev / (odds - 1)) * kellyFraction;
  return { evPercent: ev * 100, stakePercent: kelly * 100, stake: kelly * Math.max(0, bankroll) };
}

/** Stakes that return the same amount whichever side wins. */
export function arbitrageStakes(a: number, b: number, total: number) {
  if (!(a > 1) || !(b > 1) || !(total > 0)) return null;
  const cost = 1 / a + 1 / b;
  const payout = total / cost;
  return { stakes: [payout / a, payout / b] as [number, number], payout, profit: payout - total, profitPercent: (1 / cost - 1) * 100 };
}

/**
 * Turning a bonus bet into cash: place it at one book and hedge the other side with
 * real money. A bonus bet pays winnings only, not the stake.
 */
export function bonusBetHedge(bonus: number, bonusOdds: number, hedgeOdds: number) {
  if (!(bonus > 0) || !(bonusOdds > 1) || !(hedgeOdds > 1)) return null;
  const winnings = bonus * (bonusOdds - 1);
  const hedgeStake = winnings / hedgeOdds;
  const cash = winnings - hedgeStake;
  return { hedgeStake, cash, conversionPercent: (cash / bonus) * 100 };
}
