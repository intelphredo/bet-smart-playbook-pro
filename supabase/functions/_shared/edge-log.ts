/**
 * A record of every price that beat Pinnacle's fair price, good or not, and where Pinnacle's price
 * ended up. It shows which books, leagues and sizes of edge are real and which were old prices.
 * No Deno or network calls here, so the app's test suite covers it.
 */
import { type FeedEvent, findOffers, type Offer, pinnaclePrice } from "./bet-math.ts";

/** Larger gaps are kept, unlike for picks: knowing they're mistakes is part of the lesson. */
const MAX_LOGGED_EDGE = 50;

export interface EdgeRow {
  id: string;
  event_id: string;
  league: string;
  home_team: string;
  away_team: string;
  game_start_time: string;
  bet_type: string;
  side: string;
  line: number | null;
  book_id: string;
  /** As first seen. These never change. */
  first_seen_at: string;
  first_odds: number;
  first_fair_probability: number;
  first_edge_percent: number;
  first_sharp_line: number | null;
  /** Checks in which the price still beat fair */
  times_seen: number;
  best_edge_percent: number;
  /** Pinnacle's latest price on this side. It stops changing when the game starts, so it ends as the closing one. */
  close_seen_at: string;
  close_fair_probability: number;
  close_sharp_line: number | null;
  /** The book's latest price on the same number. Null once it has gone. */
  close_odds: number | null;
}

const offerId = (event: FeedEvent, o: Offer) => [event.id, o.betType, o.side, o.line ?? "", o.bookId].join(":");

/** Rows to write for one check: new edges, and the latest prices on the ones already logged. */
export function edgeRows(event: FeedEvent, logged: EdgeRow[], league: string, now: number): EdgeRow[] {
  if (!(Date.parse(event.commence_time) > now)) return [];
  const at = new Date(now).toISOString();
  const offers = new Map(findOffers(event, now, league).map((o) => [offerId(event, o), o]));
  const known = new Set(logged.map((r) => r.id));

  const updated = logged.flatMap((row) => {
    const sharp = pinnaclePrice(event, { bet_type: row.bet_type, selection: "", selection_side: row.side });
    if (!sharp) return [];
    const offer = offers.get(row.id);
    const stillGood = !!offer && offer.edgePercent > 0;
    return [{
      ...row,
      game_start_time: event.commence_time,
      times_seen: row.times_seen + (stillGood ? 1 : 0),
      best_edge_percent: Math.max(row.best_edge_percent, stillGood ? offer.edgePercent : 0),
      close_seen_at: at,
      close_fair_probability: sharp.fairProbability,
      close_sharp_line: sharp.line,
      close_odds: bookPrice(event, row),
    }];
  });

  const fresh = [...offers].flatMap(([id, o]): EdgeRow[] => known.has(id) || !(o.edgePercent > 0) || o.edgePercent > MAX_LOGGED_EDGE ? [] : [{
    id, event_id: event.id, league, home_team: event.home_team, away_team: event.away_team, game_start_time: event.commence_time,
    bet_type: o.betType, side: o.side, line: o.line, book_id: o.bookId,
    first_seen_at: at, first_odds: o.odds, first_fair_probability: o.fairProbability, first_edge_percent: o.edgePercent, first_sharp_line: o.sharpLine,
    times_seen: 1, best_edge_percent: o.edgePercent,
    close_seen_at: at, close_fair_probability: o.fairProbability, close_sharp_line: o.sharpLine, close_odds: o.odds,
  }]);
  return [...updated, ...fresh];
}

function bookPrice(event: FeedEvent, row: EdgeRow): number | null {
  const key = { moneyline: "h2h", spread: "spreads", total: "totals" }[row.bet_type];
  const name = { home: event.home_team, away: event.away_team, over: "Over", under: "Under" }[row.side];
  return event.bookmakers?.find((b) => b.key === row.book_id)?.markets?.find((m) => m.key === key)
    ?.outcomes.find((o) => o.name === name && (o.point ?? null) === row.line)?.price ?? null;
}
