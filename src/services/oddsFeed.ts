import { League } from "@/types/sports";

/**
 * The one place the app calls the fetch-odds function. Each call spends Odds API
 * credits, so simultaneous callers share a request and results are reused briefly.
 */
const MINUTE_MS = 60 * 1000;

/** One league costs 3 credits, so it refreshes often enough for Sharp Edges. All five cost 15. */
export const oddsFeedTtl = (league: string) => (league === "ALL" ? 5 : 2) * MINUTE_MS;

/** The app shows soccer scores but no soccer odds. */
const SOCCER = new Set<string>(["SOCCER", "EPL", "LA_LIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1", "MLS", "CHAMPIONS_LEAGUE"]);

export const isSoccerLeague = (league?: string) => SOCCER.has(league ?? "");

const cache = new Map<string, { at: number; events: any[] }>();
const inFlight = new Map<string, Promise<any[]>>();

async function request(league: string): Promise<any[]> {
  const response = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/fetch-odds?league=${encodeURIComponent(league)}`,
    {
      headers: {
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        "Content-Type": "application/json",
      },
    }
  );
  if (!response.ok) throw new Error(`Failed to fetch odds: ${response.status}`);
  const result = await response.json();
  if (!result.success) throw new Error(result.error || "Failed to fetch odds");
  return (result.events ?? []).filter((event: { league: string }) => !SOCCER.has(event.league));
}

export async function fetchOddsEvents(league: League | "ALL"): Promise<any[]> {
  if (SOCCER.has(league)) return [];

  const hit = cache.get(league);
  if (hit && Date.now() - hit.at < oddsFeedTtl(league)) return hit.events;

  const pending = inFlight.get(league);
  if (pending) return pending;

  const promise = request(league)
    .then(events => {
      cache.set(league, { at: Date.now(), events });
      return events;
    })
    .finally(() => inFlight.delete(league));
  inFlight.set(league, promise);
  return promise;
}
