import { League, Match } from "@/types/sports";
import { mapOddsApiToMatch } from "./oddsApiMappers";
import { fetchOddsEvents } from "./oddsFeed";
import { withoutSharpBook } from "@/utils/betting/sharpLine";

/** Odds for one league, through the edge function that holds the API key. */
export const fetchOddsApiData = async (league: League): Promise<Match[]> => {
  try {
    return withoutSharpBook(mapOddsApiToMatch(await fetchOddsEvents(league), [], league));
  } catch (error) {
    console.error(`Error fetching OddsAPI data for ${league}:`, error);
    return [];
  }
};

/** Odds for every league. Each event keeps the league it came from. */
export const fetchAllOddsApiData = async (): Promise<Match[]> => {
  try {
    const events = await fetchOddsEvents("ALL");
    return withoutSharpBook(events.flatMap(event => mapOddsApiToMatch([event], [], event.league as League)));
  } catch (error) {
    console.error("Error fetching all OddsAPI data:", error);
    return [];
  }
};
