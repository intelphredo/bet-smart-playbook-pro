/**
 * Sharp-line comparison.
 *
 * 1. Take Pinnacle's price on every side of a market.
 * 2. Remove its margin to estimate a fair probability.
 * 3. Flag any other book paying more than that fair price.
 *
 * Two margin-removal methods are used and the lower probability wins, so a bet is only
 * flagged when it is good under both. Lines must match exactly: -3 is never compared
 * with -3.5.
 */
import { BetTracking } from "@/types/betting";
import { League, LiveOdds, Match } from "@/types/sports";

export const SHARP_BOOK_ID = "pinnacle";

export type SharpMarket = "moneyline" | "spread" | "total";

export interface SharpEdge {
  id: string;
  matchId: string;
  league: League;
  homeTeam: string;
  awayTeam: string;
  startTime: string;
  market: SharpMarket;
  selection: string;
  side: BetTracking["side"];
  line?: number;
  book: string;
  bookId: string;
  /** Decimal price at the softer book */
  price: number;
  /** Pinnacle's decimal price for the same side */
  sharpPrice: number;
  /** Break-even decimal price implied by the fair probability */
  fairPrice: number;
  fairProbability: number;
  /** Expected profit per $100 staked */
  evPercent: number;
  /** Quarter Kelly, capped, as % of bankroll */
  stakePercent: number;
  /** Older of the two quotes */
  quotedAt: string;
  /** Whole-number lines can push, so the edge is slightly overstated */
  canPush: boolean;
  /** Edges this large are usually a stale or mistaken price */
  suspicious: boolean;
}

export interface SharpEdgeOptions {
  /** Book ids to look at. Empty means every book. */
  books?: string[];
  minEvPercent?: number;
  maxQuoteAgeMinutes?: number;
  kellyFraction?: number;
  maxStakePercent?: number;
  suspiciousEvPercent?: number;
  now?: number;
}

/** Older prices may already be gone at the book, so they never count as an edge. */
export const MAX_QUOTE_AGE_MINUTES = 5;

const DEFAULTS = {
  books: [] as string[],
  minEvPercent: 2,
  maxQuoteAgeMinutes: MAX_QUOTE_AGE_MINUTES,
  kellyFraction: 0.25,
  maxStakePercent: 1,
  suspiciousEvPercent: 10,
};

/** Split the margin in proportion to each side's implied probability. */
export function devigMultiplicative(prices: number[]): number[] {
  const implied = prices.map(p => 1 / p);
  const total = implied.reduce((a, b) => a + b, 0);
  return implied.map(p => p / total);
}

/** Solve for k so the implied probabilities raised to k sum to 1. Takes more off longshots. */
export function devigPower(prices: number[]): number[] {
  const implied = prices.map(p => 1 / p);
  let lo = 0.5;
  let hi = 3;
  for (let i = 0; i < 60; i++) {
    const k = (lo + hi) / 2;
    const sum = implied.reduce((a, p) => a + Math.pow(p, k), 0);
    if (sum > 1) lo = k;
    else hi = k;
  }
  const k = (lo + hi) / 2;
  return implied.map(p => Math.pow(p, k));
}

/** Lowest estimate per side. Null when the prices can't be a genuine full market. */
export function fairProbabilities(prices: number[]): number[] | null {
  if (prices.length < 2 || prices.some(p => !Number.isFinite(p) || p <= 1)) return null;
  const margin = prices.reduce((a, p) => a + 1 / p, 0);
  if (margin < 1 || margin > 1.15) return null;
  const a = devigMultiplicative(prices);
  const b = devigPower(prices);
  return a.map((p, i) => Math.min(p, b[i]));
}

export interface Side {
  side: BetTracking["side"];
  selection: string;
  line?: number;
  price: number;
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export function marketSides(quote: LiveOdds, match: Match): Record<SharpMarket, Side[] | null> {
  const home = match.homeTeam.name;
  const away = match.awayTeam.name;

  const moneyline: Side[] = [
    { side: "home", selection: home, price: quote.homeWin },
    { side: "away", selection: away, price: quote.awayWin },
  ];
  if (quote.draw && quote.draw > 1) moneyline.push({ side: "draw", selection: "Draw", price: quote.draw });

  const s = quote.spread;
  const t = quote.totals;
  return {
    moneyline: quote.homeWin > 1 && quote.awayWin > 1 ? moneyline : null,
    spread:
      s && s.homeSpread === -s.awaySpread
        ? [
            { side: "home", selection: `${home} ${signed(s.homeSpread)}`, line: s.homeSpread, price: s.homeSpreadOdds },
            { side: "away", selection: `${away} ${signed(s.awaySpread)}`, line: s.awaySpread, price: s.awaySpreadOdds },
          ]
        : null,
    total: t
      ? [
          { side: "over", selection: `Over ${t.total}`, line: t.total, price: t.overOdds },
          { side: "under", selection: `Under ${t.total}`, line: t.total, price: t.underOdds },
        ]
      : null,
  };
}

const MARKETS: SharpMarket[] = ["moneyline", "spread", "total"];

/** Every price in these games that beats Pinnacle's fair price, best first. */
export function findSharpEdges(matches: Match[], options: SharpEdgeOptions = {}): SharpEdge[] {
  const o = { ...DEFAULTS, ...options };
  const now = options.now ?? Date.now();
  const oldest = now - o.maxQuoteAgeMinutes * 60_000;
  const isFresh = (q: LiveOdds) => Date.parse(q.updatedAt) >= oldest;
  const edges: SharpEdge[] = [];

  for (const match of matches) {
    // Pregame only: live prices move faster than this feed refreshes
    if (!(Date.parse(match.startTime) > now)) continue;
    const quotes = match.liveOdds ?? [];
    const sharp = quotes.find(q => q.sportsbook.id === SHARP_BOOK_ID);
    if (!sharp || !isFresh(sharp)) continue;
    const sharpMarkets = marketSides(sharp, match);

    for (const market of MARKETS) {
      const sharpSides = sharpMarkets[market];
      const fair = sharpSides && fairProbabilities(sharpSides.map(s => s.price));
      if (!sharpSides || !fair) continue;

      for (const quote of quotes) {
        if (quote.sportsbook.id === SHARP_BOOK_ID || !isFresh(quote)) continue;
        if (o.books.length > 0 && !o.books.includes(quote.sportsbook.id)) continue;
        const sides = marketSides(quote, match)[market];
        // Same number of outcomes: a 3-way price is not comparable to a 2-way one
        if (!sides || sides.length !== sharpSides.length) continue;

        sides.forEach((side, i) => {
          if (side.line !== sharpSides[i].line || !(side.price > 1)) return;
          const evPercent = (fair[i] * side.price - 1) * 100;
          if (evPercent < o.minEvPercent) return;
          const kelly = (evPercent / (side.price - 1)) * o.kellyFraction;
          edges.push({
            id: `${match.id}-${market}-${i}-${quote.sportsbook.id}`,
            matchId: match.id,
            league: match.league,
            homeTeam: match.homeTeam.name,
            awayTeam: match.awayTeam.name,
            startTime: match.startTime,
            market,
            selection: side.selection,
            side: side.side,
            line: side.line,
            book: quote.sportsbook.name,
            bookId: quote.sportsbook.id,
            price: side.price,
            sharpPrice: sharpSides[i].price,
            fairPrice: 1 / fair[i],
            fairProbability: fair[i],
            evPercent,
            stakePercent: Math.min(kelly, o.maxStakePercent),
            quotedAt: Date.parse(quote.updatedAt) < Date.parse(sharp.updatedAt) ? quote.updatedAt : sharp.updatedAt,
            canPush: side.line !== undefined && Number.isInteger(side.line),
            suspicious: evPercent >= o.suspiciousEvPercent,
          });
        });
      }
    }
  }
  return edges.sort((a, b) => b.evPercent - a.evPercent);
}

/** False when every Pinnacle price is too old to compare against. */
export function hasFreshSharpPrice(matches: Match[], now = Date.now()): boolean {
  const oldest = now - MAX_QUOTE_AGE_MINUTES * 60_000;
  return matches.some(m => m.liveOdds?.some(q => q.sportsbook.id === SHARP_BOOK_ID && Date.parse(q.updatedAt) >= oldest));
}

/** Games in the list that carry a Pinnacle quote. */
export function countSharpGames(matches: Match[]): number {
  return matches.filter(m => m.liveOdds?.some(q => q.sportsbook.id === SHARP_BOOK_ID)).length;
}

/** The same games with the Pinnacle reference quote removed. */
export function withoutSharpBook(matches: Match[]): Match[] {
  return matches.map(m => ({
    ...m,
    liveOdds: m.liveOdds?.filter(q => q.sportsbook.id !== SHARP_BOOK_ID),
  }));
}
