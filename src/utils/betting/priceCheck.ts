/** Is this price any good? Compares it with Pinnacle's fair price and with the other books. */
import { BetSlipItem } from "@/types/betting";
import { Match } from "@/types/sports";
import { fairProbabilities, isAtLeastAsGood, marketSides, SHARP_BOOK_ID, SharpMarket } from "./sharpLine";
import { toDecimalOdds } from "./realOdds";

const MAX_AGE_MS = 15 * 60_000;
const MAX_STAKE_PERCENT = 1;

/**
 * What US sportsbooks keep of each dollar, from Illinois and New Jersey state reports:
 * about 18% on parlays in 2025, against about 5% on single bets.
 */
export const TYPICAL_KEEP = { parlay: 18, single: 5 } as const;

export interface PriceCheck {
  /** Expected profit per $100. Negative is the expected cost. */
  evPercent: number;
  fairPrice: number;
  fairProbability: number;
  /** A better price on the same bet at another book */
  better: { book: string; price: number } | null;
}

/** Quarter Kelly, never more than 1% of the bankroll. 0 without an edge. */
export function safeStakePercent(evPercent: number, decimalOdds: number): number {
  if (!(evPercent > 0) || !(decimalOdds > 1)) return 0;
  return Math.min((evPercent / (decimalOdds - 1)) * 0.25, MAX_STAKE_PERCENT);
}

/** Null when the bet has no recent Pinnacle price on the same number or a worse one, or has started. */
export function checkPrice(item: BetSlipItem, matches: Match[], now = Date.now()): PriceCheck | null {
  const market = item.betType as SharpMarket;
  const match = matches.find(m => m.id === (item.tracking?.oddsEventId ?? item.matchId));
  if (!match || !item.tracking || !["moneyline", "spread", "total"].includes(market)) return null;
  if (!(Date.parse(match.startTime) > now)) return null;

  const { side, line } = item.tracking;
  const fresh = (match.liveOdds ?? []).filter(q => Date.parse(q.updatedAt) >= now - MAX_AGE_MS);
  const sharp = fresh.find(q => q.sportsbook.id === SHARP_BOOK_ID);
  const sides = sharp && marketSides(sharp, match)[market];
  const fair = sides && fairProbabilities(sides.map(s => s.price));
  const index = sides?.findIndex(s => s.side === side && isAtLeastAsGood(side, line, s.line)) ?? -1;
  if (!fair || index < 0) return null;

  const price = toDecimalOdds(item.odds);
  let better: PriceCheck["better"] = null;
  for (const quote of fresh) {
    if (quote.sportsbook.id === SHARP_BOOK_ID) continue;
    const offer = marketSides(quote, match)[market]?.find(s => s.side === side && isAtLeastAsGood(side, s.line, line));
    // Rounding to American odds moves a price a little, so ignore tiny gaps
    if (offer && offer.price > price + 0.011 && offer.price > (better?.price ?? 0)) {
      better = { book: quote.sportsbook.name, price: offer.price };
    }
  }
  return { evPercent: (fair[index] * price - 1) * 100, fairPrice: 1 / fair[index], fairProbability: fair[index], better };
}

/** Expected result of a parlay from its legs. Null unless every leg could be checked and is a different game. */
export function parlayEvPercent(items: BetSlipItem[], checks: (PriceCheck | null)[]): number | null {
  if (items.length < 2 || new Set(items.map(i => i.matchId)).size !== items.length) return null;
  let value = 1;
  for (const check of checks) {
    if (!check) return null;
    value *= 1 + check.evPercent / 100;
  }
  return (value - 1) * 100;
}
