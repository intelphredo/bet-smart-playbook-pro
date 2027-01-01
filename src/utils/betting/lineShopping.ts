/**
 * Line shopping and arbitrage across US sportsbooks.
 *
 * Only pregame prices quoted in the last few minutes are used. Pinnacle is a
 * reference, not a book US bettors can use, so it never counts as a price to take.
 */
import { Match } from "@/types/sports";
import { fairProbabilities, MAX_QUOTE_AGE_MINUTES, marketSides, SHARP_BOOK_ID, SharpMarket, Side } from "./sharpLine";

export interface BookPrice {
  bookId: string;
  book: string;
  /** Same order as `labels`: away/home or over/under */
  sides: [Side, Side];
}

export interface PriceBoard {
  match: Match;
  market: SharpMarket;
  books: BookPrice[];
  /** Pinnacle's price on each side, for reference */
  sharp?: [Side, Side];
  /** Fair decimal price on each side at Pinnacle's line */
  fair?: [number, number];
  /** Best decimal price per side at the line most books offer */
  best: [BestPrice | null, BestPrice | null];
}

export interface BestPrice {
  bookId: string;
  book: string;
  side: Side;
}

export interface ArbitrageFind {
  id: string;
  match: Match;
  market: SharpMarket;
  legs: [BestPrice, BestPrice];
  /** Share of the total stake to put on each leg, in % */
  split: [number, number];
  /** Guaranteed return on the total stake, in %. Negative is the cost of a low-hold pair. */
  profitPercent: number;
  /** Returns this large are usually one stale or mistaken price */
  suspicious: boolean;
}

const SUSPICIOUS_ARB_PERCENT = 5;

interface Options {
  /** Book ids to use. Empty means every book. */
  books?: string[];
  now?: number;
  maxAgeMinutes?: number;
}

const isPregame = (match: Match, now: number) => Date.parse(match.startTime) > now;

/** Away first, home second. Over first, under second. Three-way markets are skipped. */
function pairOf(sides: Side[] | null): [Side, Side] | null {
  if (!sides || sides.length !== 2 || sides.some(s => !(s.price > 1))) return null;
  return sides[0].side === "home" ? [sides[1], sides[0]] : [sides[0], sides[1]];
}

function freshPairs(match: Match, market: SharpMarket, now: number, maxAgeMinutes = MAX_QUOTE_AGE_MINUTES) {
  const oldest = now - maxAgeMinutes * 60_000;
  return (match.liveOdds ?? []).flatMap(quote => {
    if (!(Date.parse(quote.updatedAt) >= oldest)) return [];
    const sides = pairOf(marketSides(quote, match)[market]);
    return sides ? [{ bookId: quote.sportsbook.id, book: quote.sportsbook.name, sides }] : [];
  });
}

/** The line most books offer. */
function commonLine(books: BookPrice[]): number | undefined {
  const counts = new Map<number | undefined, number>();
  for (const b of books) counts.set(b.sides[0].line, (counts.get(b.sides[0].line) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function bestAt(books: BookPrice[], index: 0 | 1, line: number | undefined): BestPrice | null {
  let best: BestPrice | null = null;
  for (const { bookId, book, sides } of books) {
    const side = sides[index];
    if (side.line !== line) continue;
    if (!best || side.price > best.side.price) best = { bookId, book, side };
  }
  return best;
}

/** One row per game: every book's price for a market, with the best one on each side. */
export function priceBoards(matches: Match[], market: SharpMarket, { books = [], now = Date.now(), maxAgeMinutes }: Options = {}): PriceBoard[] {
  return matches
    .filter(match => isPregame(match, now))
    .flatMap(match => {
      const pairs = freshPairs(match, market, now, maxAgeMinutes);
      const sharp = pairs.find(p => p.bookId === SHARP_BOOK_ID)?.sides;
      const mine = pairs.filter(p => p.bookId !== SHARP_BOOK_ID && (books.length === 0 || books.includes(p.bookId)));
      if (mine.length === 0) return [];

      const line = commonLine(mine);
      const probabilities = sharp && fairProbabilities(sharp.map(s => s.price));
      const best: PriceBoard["best"] = [bestAt(mine, 0, line), bestAt(mine, 1, line === undefined ? undefined : mine.find(b => b.sides[0].line === line)!.sides[1].line)];
      return [{
        match,
        market,
        books: mine,
        sharp,
        fair: probabilities ? [1 / probabilities[0], 1 / probabilities[1]] as [number, number] : undefined,
        best,
      }];
    })
    .sort((a, b) => Date.parse(a.match.startTime) - Date.parse(b.match.startTime));
}

const MARKETS: SharpMarket[] = ["moneyline", "spread", "total"];

/**
 * Pairs of opposite bets at two different books, best first. A positive return means
 * both sides together pay more than they cost. `minProfitPercent` below zero also
 * returns low-hold pairs, which are useful for clearing bonuses.
 */
export function findArbitrage(
  matches: Match[],
  { books = [], now = Date.now(), minProfitPercent = 0 }: Options & { minProfitPercent?: number } = {}
): ArbitrageFind[] {
  const finds: ArbitrageFind[] = [];
  for (const match of matches) {
    if (!isPregame(match, now)) continue;
    for (const market of MARKETS) {
      const pairs = freshPairs(match, market, now).filter(
        p => p.bookId !== SHARP_BOOK_ID && (books.length === 0 || books.includes(p.bookId))
      );
      // Spreads and totals only pair up at the same number, so one side always wins or both push
      const lines = new Set(pairs.map(p => p.sides[0].line));
      for (const line of lines) {
        const atLine = pairs.filter(p => p.sides[0].line === line);
        const first = bestAt(atLine, 0, line);
        const second = bestAt(atLine, 1, atLine[0].sides[1].line);
        if (!first || !second || first.bookId === second.bookId) continue;
        const cost = 1 / first.side.price + 1 / second.side.price;
        const profitPercent = (1 / cost - 1) * 100;
        if (profitPercent < minProfitPercent) continue;
        const share = (1 / first.side.price / cost) * 100;
        finds.push({
          id: `${match.id}-${market}-${line ?? "ml"}`,
          match,
          market,
          legs: [first, second],
          split: [share, 100 - share],
          profitPercent,
          suspicious: profitPercent >= SUSPICIOUS_ARB_PERCENT,
        });
      }
    }
  }
  return finds.sort((a, b) => b.profitPercent - a.profitPercent);
}
