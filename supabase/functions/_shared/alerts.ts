/** What gets sent to phones, and when. No Deno or network calls, so the app's tests cover it. */
import { type FeedEvent, findPick, type Offer } from "./bet-math.ts";
import type { PushMessage } from "./web-push.ts";

/** A price is only worth hearing about while it may still be there. */
export const PRICE_TTL_SECONDS = 15 * 60;
export const RESULT_TTL_SECONDS = 6 * 3600;
/** More than this is noise, and a nudge to bet too much. */
export const MAX_PRICE_ALERTS_PER_DAY = 5;

/** 11 PM to 7 AM in Denver. */
export function isQuietTime(now: number): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", hour: "numeric", hourCycle: "h23" }).format(now));
  return hour >= 23 || hour < 7;
}

const american = (n: number) => (n > 0 ? `+${Math.round(n)}` : `${Math.round(n)}`);
const fairAmerican = (p: number) => american(p <= 0.5 ? (1 / p - 1) * 100 : -100 / (1 / p - 1));

/** The best bet on a game at the books this person uses. An empty list means any book. */
export function pickFor(event: FeedEvent, books: string[], now: number, league = ""): Offer | null {
  if (books.length === 0) return findPick(event, now, league);
  return findPick({ ...event, bookmakers: event.bookmakers?.filter((b) => b.key === "pinnacle" || books.includes(b.key)) }, now, league);
}

export function priceMessage(event: FeedEvent, pick: Offer): PushMessage {
  const start = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "short", hour: "numeric", minute: "2-digit" }).format(Date.parse(event.commence_time));
  const bet = pick.betType === "moneyline" ? `${pick.selection} to win` : pick.selection;
  return {
    title: `${pick.book}: ${bet} ${american(pick.odds)}`,
    body: `Fair price ${fairAmerican(pick.fairProbability)}, a ${pick.edgePercent.toFixed(1)}% edge. ${event.away_team} @ ${event.home_team}, ${start}. Check the price before you bet.`,
    // Opens this game with the alerted bet on top
    url: `/game/${encodeURIComponent(event.id)}?bet=${pick.betType}.${pick.side}.${pick.bookId}`,
    tag: `price-${event.id}`,
  };
}
