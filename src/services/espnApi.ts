import { Match, League } from "@/types/sports";
import { ESPN_API_BASE, ESPN_SCOREBOARD_PATHS } from "./espnConstants";
import { mapESPNEventToMatch, ESPNResponse } from "./espnMappers";
import { format, addDays } from "date-fns";
import { fetchWithTimeout } from "@/utils/network/fetchWithTimeout";

const LEAGUES: League[] = ["NBA", "NFL", "MLB", "NHL", "NCAAF", "NCAAB"];

/** How long a day with nothing in progress is reused before asking again. */
const QUIET_DAY_MS = 5 * 60 * 1000;
const ABOUT_TO_START_MS = 2 * 60 * 1000;
const LATE_START_MS = 6 * 60 * 60 * 1000;

export interface ESPNDataStatus {
  source: "live" | "mock";
  lastUpdated: Date;
  errors: string[];
}

let dataStatus: ESPNDataStatus = { source: "mock", lastUpdated: new Date(), errors: [] };
export const getESPNDataStatus = (): ESPNDataStatus => dataStatus;

/** True while a game is being played, or should be starting, so scores can change any second. */
export function hasActiveGame(matches: Match[], now = Date.now()): boolean {
  return matches.some(m => {
    if (m.status === "live") return true;
    if (m.status === "finished") return false;
    const start = Date.parse(m.startTime);
    return start < now + ABOUT_TO_START_MS && start > now - LATE_START_MS;
  });
}

const savedDays = new Map<string, { at: number; matches: Match[] }>();
const loading = new Map<string, Promise<Match[]>>();

/** Forget quiet days, so the next load asks for everything again. */
export const clearSavedDays = () => savedDays.clear();

async function loadDay(league: League, day: string): Promise<Match[]> {
  const path = ESPN_SCOREBOARD_PATHS[league];
  if (!path) return [];
  const response = await fetchWithTimeout(`${ESPN_API_BASE}/${path}&dates=${day}`, 10000, { cache: "no-store" });
  if (!response.ok) throw new Error(`ESPN ${league}: ${response.status}`);
  const data: ESPNResponse = await response.json();
  return (data.events ?? [])
    .map(event => mapESPNEventToMatch(event, league))
    .filter((m): m is Match => m !== null);
}

function fetchDay(league: League, day: string): Promise<Match[]> {
  const key = `${league}-${day}`;
  const saved = savedDays.get(key);
  if (saved && Date.now() - saved.at < QUIET_DAY_MS && !hasActiveGame(saved.matches)) {
    return Promise.resolve(saved.matches);
  }
  const current = loading.get(key);
  if (current) return current;
  const request = loadDay(league, day)
    .then(matches => {
      savedDays.set(key, { at: Date.now(), matches });
      return matches;
    })
    .finally(() => loading.delete(key));
  loading.set(key, request);
  return request;
}

/**
 * Games for the given days, counted from today (0 = today, -1 = yesterday).
 * A league that fails keeps its last known games; if nothing loads at all it throws,
 * so the screen doesn't claim old scores are fresh.
 */
export async function fetchGames(league: League | "ALL", dayOffsets: number[]): Promise<Match[]> {
  const leagues = league === "ALL" ? LEAGUES : [league];
  const today = new Date();
  const wanted = leagues.flatMap(l => dayOffsets.map(offset => ({ league: l, day: format(addDays(today, offset), "yyyyMMdd") })));
  const results = await Promise.allSettled(wanted.map(w => fetchDay(w.league, w.day)));

  const errors = new Set<string>();
  const byId = new Map<string, Match>();
  results.forEach((result, i) => {
    if (result.status === "rejected") errors.add(String(result.reason?.message ?? result.reason));
    const matches = result.status === "fulfilled"
      ? result.value
      : savedDays.get(`${wanted[i].league}-${wanted[i].day}`)?.matches ?? [];
    for (const match of matches) byId.set(match.id, match);
  });

  const anyLoaded = results.some(r => r.status === "fulfilled");
  dataStatus = {
    source: anyLoaded ? "live" : "mock",
    lastUpdated: anyLoaded ? new Date() : dataStatus.lastUpdated,
    errors: [...errors],
  };
  if (!anyLoaded && results.length > 0) throw new Error([...errors][0]);
  return [...byId.values()];
}
