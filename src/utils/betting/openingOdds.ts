import type { Tables } from "@/integrations/supabase/types";
import { League, OpeningOdds } from "@/types/sports";
import { isSoccerLeague } from "@/services/oddsFeed";
import { isSameTeam } from "@/utils/teamMatching";

export type SavedOpening = Tables<"opening_odds">;

/** What a game needs for its opening line to be found */
export interface OpeningGame {
  id: string;
  league?: string;
  homeName?: string;
  awayName?: string;
  startTime: string;
  oddsEventId?: string;
  openingOdds?: OpeningOdds;
}

const number = (value: unknown): number | null => {
  const text = String(value ?? "").replace(/^[ou]/i, "");
  if (/^even$/i.test(text)) return 100;
  const n = text === "" ? NaN : Number(text);
  return Number.isFinite(n) ? n : null;
};
const isPrice = (n: number | null): n is number => n !== null && Math.abs(n) >= 100;

/** The book's real opening line. ESPN lists it until the game ends. */
export function espnOpeningOdds(raw: unknown, league: League): OpeningOdds | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const odds = raw as any;
  const book = odds?.provider?.displayName ?? odds?.provider?.name;
  if (!book || isSoccerLeague(league)) return undefined;

  const open = (market: string, side: string) => odds[market]?.[side]?.open;
  const result: OpeningOdds = { book, isOpener: true };

  const home = number(open("moneyline", "home")?.odds);
  const away = number(open("moneyline", "away")?.odds);
  if (isPrice(home) && isPrice(away)) result.moneyline = { home, away };

  const line = number(open("pointSpread", "home")?.line);
  const homeSpread = number(open("pointSpread", "home")?.odds);
  const awaySpread = number(open("pointSpread", "away")?.odds);
  if (line !== null && isPrice(homeSpread) && isPrice(awaySpread)) {
    result.spread = { line, home: homeSpread, away: awaySpread };
  }

  const total = number(open("total", "over")?.line);
  const over = number(open("total", "over")?.odds);
  const under = number(open("total", "under")?.odds);
  if (total !== null && isPrice(over) && isPrice(under)) result.total = { line: total, over, under };

  return result.moneyline || result.spread || result.total ? result : undefined;
}

export function fromSaved(row: SavedOpening): OpeningOdds {
  const pair = (a: number | null, b: number | null) => a !== null && b !== null;
  return {
    book: row.book_name,
    isOpener: false,
    moneyline: pair(row.home_price, row.away_price) ? { home: row.home_price!, away: row.away_price! } : undefined,
    spread: row.home_spread !== null && pair(row.home_spread_price, row.away_spread_price)
      ? { line: Number(row.home_spread), home: row.home_spread_price!, away: row.away_spread_price! } : undefined,
    total: row.total !== null && pair(row.over_price, row.under_price)
      ? { line: Number(row.total), over: row.over_price!, under: row.under_price! } : undefined,
  };
}

const MAX_START_GAP_MS = 3 * 60 * 60 * 1000;

/** The real opener if known, otherwise the first price EdgeIQ saved for the same game. */
export function openingFor(game: OpeningGame, saved: SavedOpening[]): OpeningOdds | undefined {
  if (game.openingOdds) return game.openingOdds;
  const row = saved.find(r => r.event_id === game.oddsEventId || r.event_id === game.id) ?? onlyMatch(game, saved);
  return row && fromSaved(row);
}

function onlyMatch({ league, homeName, awayName, startTime }: OpeningGame, saved: SavedOpening[]) {
  if (!homeName || !awayName) return undefined;
  const found = saved.filter(r =>
    r.league === league?.toUpperCase() &&
    Math.abs(Date.parse(r.game_start_time) - Date.parse(startTime)) < MAX_START_GAP_MS &&
    isSameTeam(r.home_team, homeName) && isSameTeam(r.away_team, awayName)
  );
  return found.length === 1 ? found[0] : undefined;
}
