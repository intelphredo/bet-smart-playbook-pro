import { fetchWithRetry } from "./fetch-utils.ts";
import { type FeedEvent, type FinalScore, finalScore, type ScoreEvent } from "./bet-math.ts";
import { SPORT_KEYS } from "./sport-keys.ts";

const BASE_URL = "https://api.the-odds-api.com/v4/sports";

async function get<T>(league: string, path: string, params: Record<string, string>): Promise<T[]> {
  const apiKey = Deno.env.get("ODDS_API_KEY");
  if (!apiKey) throw new Error("Odds API key not configured");
  const query = new URLSearchParams({ apiKey, ...params });
  const response = await fetchWithRetry(`${BASE_URL}/${SPORT_KEYS[league]}/${path}?${query}`, { timeout: 15000 }, { maxRetries: 1 });
  // The URL holds the key, so only the status is ever reported
  if (!response.ok) throw new Error(`Odds API ${path} for ${league}: ${response.status}`);
  return await response.json();
}

const isoSeconds = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");

/** Final scores by game id. 2 credits per call. */
export async function fetchFinalScores(league: string, eventIds: string[]): Promise<Map<string, FinalScore>> {
  const events = await get<ScoreEvent>(league, "scores", { daysFrom: "3", eventIds: eventIds.join(",") });
  const finals = new Map<string, FinalScore>();
  for (const event of events) {
    const score = finalScore(event);
    if (score) finals.set(event.id, score);
  }
  return finals;
}

/** Games that start in the given window. Free. */
export function fetchUpcomingEvents(league: string, fromMs: number, toMs: number): Promise<FeedEvent[]> {
  return get<FeedEvent>(league, "events", { commenceTimeFrom: isoSeconds(fromMs), commenceTimeTo: isoSeconds(toMs) });
}

/** Moneylines at US books for the given games. 1 credit per call. */
export function fetchMoneylines(league: string, eventIds: string[]): Promise<FeedEvent[]> {
  return get<FeedEvent>(league, "odds", {
    markets: "h2h",
    bookmakers: "draftkings,fanduel,betmgm,betrivers,espnbet",
    oddsFormat: "american",
    eventIds: eventIds.join(","),
  });
}
