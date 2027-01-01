import { Match } from "@/types/sports";
import { isSoccerLeague } from "@/services/oddsFeed";

/** Games for the scores strip: live, then latest results, then next up. No soccer. */
export function scoreStripGames(live: Match[], finished: Match[], upcoming: Match[]): Match[] {
  // Soccer is dropped before the cut to 10, so it never takes another game's place
  const pick = (matches: Match[]) => matches.filter((match) => !isSoccerLeague(match.league));
  return [...pick(live), ...pick(finished).slice(0, 10), ...pick(upcoming).slice(0, 10)].slice(0, 20);
}
