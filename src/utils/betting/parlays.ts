import { addDays, format } from "@/lib/appTime";
import { BetStatus, SlipLeg, UserBet } from "@/types/betting";
import { teamFits } from "./importBets";
import { gradePick, periodsIn, PeriodScores, readGamePick, readPeriodPick, ScorePick } from "./periodBets";

export const PARLAY_LEAGUES = ["NFL", "NCAAF", "NBA", "NCAAB", "NHL", "WNBA", "MLB"];
const HOUR = 3600_000;

/** ESPN's games by league */
export type GamesByLeague = Map<string, PeriodScores[]>;

/** Legs read from the screenshot, or from the text of a parlay typed in or saved before legs were. */
export function legsOf(bet: Pick<UserBet, "selection" | "parlay_details">): { complete: boolean; legs: SlipLeg[] } {
  if (bet.parlay_details) return bet.parlay_details;
  if (/round\s*robin|teaser/i.test(bet.selection)) return { complete: false, legs: [] };
  const legs = bet.selection.split(/\s+\+\s+(?!\d)/).map(s => s.trim()).filter(Boolean)
    .map(selection => ({ selection, league: null, homeTeam: "", awayTeam: "", gameDate: null, isProp: false }));
  return { complete: legs.length >= 2, legs: legs.length >= 2 ? legs : [] };
}

/** The days a parlay's games can be on. Without a date that includes days to come, to see if a team plays twice. */
export function parlayDays(bet: Pick<UserBet, "placed_at" | "selection" | "parlay_details">, now: number): string[] {
  const days = new Set<string>();
  const today = format(now, "yyyyMMdd");
  for (const leg of legsOf(bet).legs) {
    if (leg.gameDate) {
      const day = format(leg.gameDate, "yyyyMMdd");
      if (day <= today) days.add(day);
    }
    else for (const i of [-1, 0, 1, 2]) days.add(format(addDays(bet.placed_at, i), "yyyyMMdd"));
  }
  return [...days].sort();
}

const readLeg = (leg: SlipLeg): ScorePick | null => readPeriodPick(leg.selection) ?? (leg.isProp ? null : readGamePick(leg.selection));

/** The one game a leg is on. Null when none or several fit: a wrong game would settle the parlay wrongly. */
function gameOf(leg: SlipLeg, pick: ScorePick, placedAt: string, games: GamesByLeague): { league: string; game: PeriodScores } | null {
  const named = [leg.homeTeam, leg.awayTeam].filter(Boolean);
  if (named.length < 2 && !pick.team) return null;
  const placed = Date.parse(placedAt);
  const day = leg.gameDate && format(leg.gameDate, "yyyyMMdd");
  const found = [...games]
    // College basketball has no quarters, for example, so "Iowa 3rd Quarter" is their football game
    .filter(([league]) => (!leg.league || leg.league === league) && (pick.unit === "game" || periodsIn(pick, league)))
    .flatMap(([league, list]) =>
    list.filter(g => {
      const start = Date.parse(g.start);
      if (day ? format(g.start, "yyyyMMdd") !== day : start < placed - 6 * HOUR || start > placed + 48 * HOUR) return false;
      const plays = (team: string) => [g.home.name, g.away.name].filter(n => teamFits(n, team, league)).length === 1;
      if (pick.team && !plays(pick.team)) return false;
      return named.length < 2 || (plays(named[0]) && plays(named[1]) && teamFits(g.home.name, named[0], league) !== teamFits(g.home.name, named[1], league));
    }).map(game => ({ league, game })));
  return found.length === 1 ? found[0] : null;
}

/**
 * A parlay's result once it is certain, or null. One lost leg loses it, even while other games
 * are on. It is won only when every leg was read and won. A refunded leg changes the payout by
 * an amount the slip doesn't show, so those are left to the person.
 */
export function gradeParlay(
  bet: Pick<UserBet, "placed_at" | "selection" | "parlay_details">, games: GamesByLeague,
): { status: Extract<BetStatus, "won" | "lost">; note: string } | null {
  const { complete, legs } = legsOf(bet);
  const results = legs.map(leg => {
    const pick = readLeg(leg);
    const on = pick && gameOf(leg, pick, bet.placed_at, games);
    return on && pick ? { leg, result: gradePick(pick, on.league, on.game) } : { leg, result: null };
  });
  const lost = results.find(r => r.result?.status === "lost");
  if (lost) return { status: "lost", note: `Lost on ${lost.leg.selection} (${lost.result!.score})` };
  return complete && results.length >= 2 && results.every(r => r.result?.status === "won")
    ? { status: "won", note: `All ${results.length} legs won` } : null;
}
