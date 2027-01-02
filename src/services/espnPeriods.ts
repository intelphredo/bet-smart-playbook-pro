import { ESPN_API_BASE, ESPN_SCOREBOARD_PATHS } from "@/services/espnConstants";
import { PeriodScores } from "@/utils/betting/periodBets";
import { fetchWithTimeout } from "@/utils/network/fetchWithTimeout";

interface Competitor {
  homeAway?: string;
  score?: string;
  team?: { displayName?: string };
  linescores?: { value?: number }[];
}
interface ScoreboardEvent {
  id: string;
  date: string;
  competitions?: { competitors?: Competitor[]; status?: Status }[];
  status?: Status;
}
interface Status { period?: number; type?: { name?: string; completed?: boolean } }

export function toPeriodScores(event: ScoreboardEvent): PeriodScores | null {
  const competition = event.competitions?.[0];
  const status = competition?.status ?? event.status;
  const side = (which: string) => {
    const c = competition?.competitors?.find(x => x.homeAway === which);
    const periods = c?.linescores?.map(l => Number(l.value));
    // Games that haven't started are kept, so a team playing twice is never mistaken for once
    if (!c?.team?.displayName || !(periods ?? []).every(Number.isFinite)) return null;
    return { name: c.team.displayName, score: Number(c.score ?? 0), periods: periods ?? [] };
  };
  const home = side("home");
  const away = side("away");
  if (!home || !away || !status) return null;
  const period = status.period ?? 0;
  const between = status.type?.name === "STATUS_HALFTIME" || status.type?.name === "STATUS_END_PERIOD";
  const isFinal = status.type?.completed === true;
  return { id: event.id, start: event.date, home, away, isFinal, finished: isFinal || between ? period : Math.max(0, period - 1) };
}

const finishedDays = new Map<string, PeriodScores[]>();

/** Scores by period for a league on one day ("YYYYMMDD"). ESPN refuses a range of days. */
export async function fetchPeriodScores(league: string, day: string): Promise<PeriodScores[]> {
  const path = ESPN_SCOREBOARD_PATHS[league];
  if (!path) return [];
  const key = `${league}-${day}`;
  const saved = finishedDays.get(key);
  if (saved) return saved;
  const response = await fetchWithTimeout(`${ESPN_API_BASE}/${path}&dates=${day}`, 10000, { cache: "no-store" });
  if (!response.ok) throw new Error(`ESPN scores for ${league}: ${response.status}`);
  const data: { events?: ScoreboardEvent[] } = await response.json();
  const events = data.events ?? [];
  const games = events.map(toPeriodScores).filter((g): g is PeriodScores => g !== null);
  // Nothing left to change, so don't ask again every minute
  if (events.length > 0 && games.length === events.length && games.every(g => g.isFinal)) finishedDays.set(key, games);
  return games;
}
