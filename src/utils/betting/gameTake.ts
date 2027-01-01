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

/** The best current price on a saved pick's side at these books, judged by Pinnacle's price now. */
export function pickAtBooks(match: Match, pick: { bet_type: string | null; selection_side: string | null }, books: string[], now = Date.now()) {
  const offers = findSharpEdges([match], { books, minEvPercent: -100, maxQuoteAgeMinutes: SHOW_MINUTES, now });
  return offers.find(o => o.market === pick.bet_type && o.side === pick.selection_side && !o.suspicious) ?? null;
}

/**
 * The market's forecast of the total: Pinnacle's number before the game, any fresh book's during it.
 * With a football or basketball spread it also gives the score the two numbers add up to.
 */
export function totalForecast(match: Match, now = Date.now()) {
  const isLive = match.status === "live";
  if (!isLive && !(Date.parse(match.startTime) > now)) return null;
  const maxAge = (isLive ? MAX_QUOTE_AGE_MINUTES : SHOW_MINUTES) * 60_000;
  const usable = (match.liveOdds ?? []).filter(q =>
    q.totals && q.totals.overOdds > 1 && q.totals.underOdds > 1 && now - Date.parse(q.updatedAt) <= maxAge);
  const quote = usable.find(q => q.sportsbook.id === SHARP_BOOK_ID) ?? (isLive ? usable[0] : undefined);
  if (!quote?.totals) return null;
  const { total, overOdds, underOdds } = quote.totals;
  const over = Math.round(devigMultiplicative([overOdds, underOdds])[0] * 100);

  // Hockey and baseball spreads are always 1.5, so they say nothing about the score
  const spread = ["NFL", "NCAAF", "NBA", "NCAAB", "WNBA"].includes(match.league) ? quote.spread?.homeSpread : undefined;
  const home = spread === undefined ? NaN : Math.round((total - spread) / 2);
  const away = spread === undefined ? NaN : Math.round((total + spread) / 2);
  const score = Number.isFinite(home) && home !== away && Math.min(home, away) >= 0 ? { home, away } : null;
  return { line: total, over, under: 100 - over, score, updatedAt: quote.updatedAt, book: quote.sportsbook.name };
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
