import { Match } from "@/types/sports";
import { devigMultiplicative, findSharpEdges, MAX_QUOTE_AGE_MINUTES, SHARP_BOOK_ID, SharpEdge, SharpMarket } from "./sharpLine";

/** Prices up to this old are shown with their time; a bet is only suggested on a fresh one. */
const SHOW_MINUTES = 30;
const MIN_EDGE = 2;
const MARKETS: SharpMarket[] = ["moneyline", "spread", "total"];

/** The best-value bet in each market, and the one worth making, if any. */
export function bestOfEachMarket(match: Match, books: string[] = [], now = Date.now()) {
  const all = findSharpEdges([match], { books, minEvPercent: -100, maxQuoteAgeMinutes: SHOW_MINUTES, now });
  const options = MARKETS.flatMap(market => all.find(e => e.market === market) ?? []);
  const fresh = (e: SharpEdge) => now - Date.parse(e.quotedAt) <= MAX_QUOTE_AGE_MINUTES * 60_000;
  const bet = all.find(e => e.evPercent >= MIN_EDGE && !e.suspicious && fresh(e)) ?? null;
  return { options: options.sort((a, b) => b.evPercent - a.evPercent), bet };
}

/** Chance to win during a game, from one book's current price. Null when no price is fresh. */
export function liveChance(match: Match, now = Date.now()) {
  const fresh = (match.liveOdds ?? [])
    .filter(q => !q.draw && q.homeWin > 1 && q.awayWin > 1 && now - Date.parse(q.updatedAt) <= MAX_QUOTE_AGE_MINUTES * 60_000)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const quote = fresh.find(q => q.sportsbook.id === SHARP_BOOK_ID) ?? fresh[0];
  if (!quote) return null;
  const home = Math.round(devigMultiplicative([quote.homeWin, quote.awayWin])[0] * 100);
  return { home, away: 100 - home, updatedAt: quote.updatedAt, book: quote.sportsbook.name };
}
