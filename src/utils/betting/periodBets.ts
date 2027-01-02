import { BetStatus, UserBet } from "@/types/betting";
import { teamFits } from "@/utils/betting/importBets";

/** One game from ESPN's scoreboard, as far as grading needs it. */
export interface PeriodScores {
  id: string;
  start: string;
  home: { name: string; score: number; periods: number[] };
  away: { name: string; score: number; periods: number[] };
  /** How many periods are over */
  finished: number;
  isFinal: boolean;
}

export interface ScorePick {
  unit: "quarter" | "half" | "period" | "game";
  number: number;
  type: "moneyline" | "spread" | "total";
  team?: string;
  side?: "over" | "under";
  line?: number;
}

const ORDINAL: Record<string, number> = { "1st": 1, first: 1, "2nd": 2, second: 2, "3rd": 3, third: 3, "4th": 4, fourth: 4 };
const PERIOD = /\b(1st|2nd|3rd|4th|first|second|third|fourth)\s+(quarter|qtr|half|period)\b|\b([1-4])(q|h|p)\b|\b(q|h|p)([1-4])\b/gi;
const UNIT: Record<string, ScorePick["unit"]> = { quarter: "quarter", qtr: "quarter", q: "quarter", half: "half", h: "half", period: "period", p: "period" };

/**
 * Reads picks like "Iowa 2nd Quarter Winner", "Over 24.5 1st Half" or "1Q Broncos -0.5".
 * What is left after the period must be only a team, a team and spread, or over/under and a
 * number, so player props and team totals are never mistaken for these.
 */
export function readPeriodPick(selection: string): ScorePick | null {
  const found = [...selection.matchAll(PERIOD)];
  if (found.length !== 1) return null;
  const m = found[0];
  const unit = UNIT[(m[2] ?? m[4] ?? m[5]).toLowerCase()];
  const number = m[1] ? ORDINAL[m[1].toLowerCase()] : Number(m[3] ?? m[6]);
  if (unit === "half" && number > 2) return null;

  return readPick(selection.replace(PERIOD, " "), unit, number);
}

/** Reads full-game picks the same way: "Denver Broncos -3.5", "Over 44.5", "Iowa Moneyline". */
export function readGamePick(selection: string): ScorePick | null {
  if (selection.match(PERIOD) || /\b(regulation|3-way|60 min|draw|tie|first|last|team total|race)\b/i.test(selection)) return null;
  return readPick(selection, "game", 1);
}

function readPick(text: string, unit: ScorePick["unit"], number: number): ScorePick | null {
  const rest = text.replace(/[()|,:]|\s[-–]\s/g, " ")
    .replace(/\b(winner|moneyline|money line|ml|to win|spread|total points|total goals|total|points|goals)\b/gi, " ")
    .replace(/\s+/g, " ").trim();
  const total = rest.match(/^(over|under)\s+(\d+(?:\.\d+)?)$/i);
  if (total) return { unit, number, type: "total", side: total[1].toLowerCase() as "over" | "under", line: Number(total[2]) };
  // "to" is left only by other bets, like "Iowa to score first"
  if (!rest || /\b(over|under|to)\b/i.test(rest)) return null;
  const spread = rest.match(/^(.+?)\s+([+-]\d+(?:\.\d+)?)$/);
  return spread
    ? { unit, number, type: "spread", team: spread[1], line: Number(spread[2]) }
    : { unit, number, type: "moneyline", team: rest };
}

type Bet = Pick<UserBet, "bet_type" | "selection" | "match_title" | "league" | "placed_at">;
const LEAGUES = new Set(["NFL", "NCAAF", "NBA", "WNBA", "NCAAB", "NHL"]);

function teamsOf(bet: Pick<Bet, "match_title">): string[] | null {
  const teams = bet.match_title.split(/\s+(?:@|at|vs\.?|v)\s+/i);
  return teams.length === 2 ? teams : null;
}

/** True for bets EdgeIQ can settle from a score by quarter, half or period. */
export function isPeriodBet(bet: Pick<Bet, "bet_type" | "selection" | "match_title" | "league">): boolean {
  const pick = bet.bet_type === "prop" && LEAGUES.has(bet.league ?? "") ? readPeriodPick(bet.selection) : null;
  const teams = teamsOf(bet);
  if (!pick || !teams) return false;
  return pick.type === "total" || teams.filter(t => teamFits(t, pick.team!, bet.league!) || teamFits(pick.team!, t, bet.league!)).length === 1;
}

const HOUR = 3600_000;

/** The one game this bet is on, or null. Live bets are placed after the start. */
export function gameFor(bet: Bet, games: PeriodScores[]): PeriodScores | null {
  const teams = teamsOf(bet);
  if (!teams) return null;
  const placed = Date.parse(bet.placed_at);
  const fits = (g: PeriodScores, home: string, away: string) =>
    teamFits(g.home.name, home, bet.league!) && teamFits(g.away.name, away, bet.league!);
  const found = games.filter(g => {
    const start = Date.parse(g.start);
    return start > placed - 6 * HOUR && start < placed + 7 * 24 * HOUR
      && (fits(g, teams[0], teams[1]) || fits(g, teams[1], teams[0]));
  });
  return found.length === 1 ? found[0] : null;
}

/** Which periods make up the bet, counted from 0. Null when the sport has no such thing. */
export function periodsIn(pick: ScorePick, league: string): number[] | null {
  const regulation = league === "NCAAB" ? 2 : league === "NHL" ? 3 : 4;
  if (pick.unit === "period") return regulation === 3 && pick.number <= 3 ? [pick.number - 1] : null;
  if (pick.unit === "quarter") return regulation === 4 ? [pick.number - 1] : null;
  if (regulation === 3) return null;
  return regulation === 2 ? [pick.number - 1] : pick.number === 1 ? [0, 1] : [2, 3];
}

/**
 * Result of a quarter, half or period bet, or null while it is open or not certain. Left to
 * the person: a tied winner bet, which some books refund and others lose, and second halves
 * with overtime, which books count differently.
 */
export function gradePeriodBet(bet: Bet, game: PeriodScores): { status: BetStatus; score: string } | null {
  const pick = readPeriodPick(bet.selection);
  return pick && gradePick(pick, bet.league ?? "", game);
}

export function gradePick(pick: ScorePick, league: string, game: PeriodScores): { status: BetStatus; score: string } | null {
  // A full-game bet counts every period played, overtime included
  const periods = pick.unit === "game" ? (game.isFinal ? game.home.periods.map((_, i) => i) : null) : periodsIn(pick, league);
  if (!periods?.length || game.finished <= Math.max(...periods)) return null;
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  // While the two disagree, one of them is behind or being corrected
  if (sum(game.home.periods) !== game.home.score || sum(game.away.periods) !== game.away.score) return null;
  const last = Math.max(...periods);
  if (pick.unit === "half" && pick.number === 2 && (!game.isFinal || game.home.periods.length > last + 1)) return null;

  // The final score, not the periods: a home team that is ahead skips baseball's last half inning
  const home = pick.unit === "game" ? game.home.score : sum(periods.map(i => game.home.periods[i]));
  const away = pick.unit === "game" ? game.away.score : sum(periods.map(i => game.away.periods[i]));
  if (!Number.isFinite(home) || !Number.isFinite(away)) return null;
  const score = `${game.away.name} ${away}, ${game.home.name} ${home}`;
  const by = (margin: number) => ({ status: (margin > 0 ? "won" : margin < 0 ? "lost" : "push") as BetStatus, score });

  if (pick.type === "total") return by(pick.side === "over" ? home + away - pick.line! : pick.line! - home - away);
  const isHome = teamFits(game.home.name, pick.team!, league);
  if (isHome === teamFits(game.away.name, pick.team!, league)) return null;
  const margin = isHome ? home - away : away - home;
  if (pick.type === "spread") return by(margin + pick.line!);
  return margin === 0 ? null : by(margin);
}
