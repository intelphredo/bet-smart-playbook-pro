import { format, parseISO } from "@/lib/appTime";
import { BetStatus, BetType, ParlayDetails, UserBet } from "@/types/betting";
import type { Json } from "@/integrations/supabase/types";
import { toDecimalOdds } from "@/utils/betting/realOdds";
import { SPORTSBOOKS } from "@/utils/betting/sportsbooks";

/** A bet as read from a sportsbook screenshot by the scan-bet-slip function. Nothing in it is trusted. */
export type ScannedBet = Partial<Record<
  "stake" | "odds" | "matchTitle" | "homeTeam" | "awayTeam" | "league" | "sportsbook" | "betType" | "selection" |
  "pickTeam" | "overUnder" | "line" | "result" | "payout" | "bonusBet" | "placedAt" | "gameDate" | "confidence" | "legs" | "legCount" | "allMustWin", unknown
>>;

/** A game from the odds feed. Rows of the opening_odds table fit. */
export interface KnownGame {
  event_id: string;
  league: string;
  home_team: string;
  away_team: string;
  game_start_time: string;
}

export interface ImportedBet {
  key: string;
  matchTitle: string;
  league: string | null;
  betType: BetType;
  selection: string;
  odds: number | null;
  stake: number | null;
  /** Total returned for a settled bet, when the sportsbook showed it */
  payout: number | null;
  status: BetStatus;
  sportsbook: string | null;
  /** ISO time, or null when the screenshot didn't show it */
  placedAt: string | null;
  side: "home" | "away" | "over" | "under" | null;
  line: number | null;
  game: KnownGame | null;
  bonusBet: boolean;
  cashedOut: boolean;
  unsure: boolean;
  parlay: ParlayDetails | null;
}

export type ImportAction =
  | { kind: "new" }
  | { kind: "update"; betId: string }
  | { kind: "tracked" };

const BET_TYPES: BetType[] = ["moneyline", "spread", "total", "parlay", "prop"];
const LEAGUES = ["NFL", "NCAAF", "NBA", "NCAAB", "WNBA", "MLB", "NHL", "CFL", "UFC"];
const DAY_MS = 24 * 60 * 60 * 1000;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const number = (v: unknown): number | null => {
  const n = typeof v === "string" ? parseFloat(v.replace(/[$,]/g, "")) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

/** "2026-12-31" or "2026-12-31T18:05", read as Denver time. Impossible dates give null. */
function denverTime(value: unknown): string | null {
  const m = text(value, 40).match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return null;
  const day = parseISO(m[1]).getTime();
  if (Number.isNaN(day)) return null;
  return new Date(day + (Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) * 60_000).toISOString();
}

const MAX_LEGS = 25;

/** The legs of a parlay. Incomplete ones can still lose, but are never marked won. */
function readLegs(raw: ScannedBet): ParlayDetails {
  const list = (Array.isArray(raw.legs) ? raw.legs : []).slice(0, MAX_LEGS) as ScannedBet[];
  const legs = list.filter(l => l && typeof l === "object" && text(l.selection, 200)).map(l => ({
    selection: text(l.selection, 200),
    league: LEAGUES.find(x => x === text(l.league, 20).toUpperCase()) ?? null,
    homeTeam: text(l.homeTeam, 100),
    awayTeam: text(l.awayTeam, 100),
    gameDate: denverTime(l.gameDate),
    isProp: !["moneyline", "spread", "total"].includes(String(l.betType)),
  }));
  // A round robin can lose a leg and still pay, so its legs decide nothing
  if (raw.allMustWin === false) return { complete: false, legs: [] };
  return { complete: legs.length >= 2 && legs.length === list.length && number(raw.legCount) === legs.length, legs };
}

function bookName(value: unknown): string | null {
  const raw = text(value, 60);
  const plain = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!plain) return null;
  const known = SPORTSBOOKS.find(b => plain.includes(b.name.toLowerCase().replace(/[^a-z0-9]/g, "")));
  return known?.name ?? (plain.includes("espnbet") ? "theScore Bet" : raw);
}

const PRO_LEAGUES = new Set(["NFL", "NBA", "NHL", "MLB", "WNBA"]);
/** Words that make another school of it: "Texas" is not "Texas Tech". */
const OTHER_SCHOOL = new Set([
  "state", "st", "tech", "am", "at", "a", "southern", "northern", "eastern", "western", "central", "oh", "ohio",
  "valley", "international", "atlantic", "gulf", "coast", "christian", "city", "baptist", "marymount", "poly", "san",
]);
const plainTeam = (name: string) =>
  name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'.&]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Feed name and slip name mean the same team. Stricter than isSameTeam, because this decides
 * which score grades a bet. Slips may show a nickname, a city or school, or "DEN Broncos".
 */
export function teamFits(feedName: string, slipName: string, league: string): boolean {
  const pro = PRO_LEAGUES.has(league);
  const feed = plainTeam(feedName);
  const slip = plainTeam(pro ? slipName.trim().replace(/^[A-Z]{2,4}\s+(?=\S)/, "") : slipName);
  if (!feed || !slip) return false;
  if (feed === slip || feed.endsWith(` ${slip}`)) return true;
  return feed.startsWith(`${slip} `) && (pro || !OTHER_SCHOOL.has(feed.slice(slip.length + 1).split(" ")[0]));
}

/**
 * The one feed game this bet is on. Null when none or several fit: a bet tied to the wrong
 * game would be graded with the wrong score, which is worse than settling it by hand.
 */
export function findGame(
  bet: { league: string | null; homeTeam: string; awayTeam: string; gameDate: string | null; settled: boolean },
  games: KnownGame[], now: number,
): KnownGame | null {
  if (!bet.homeTeam || !bet.awayTeam) return null;
  const day = bet.gameDate && format(bet.gameDate, "yyyy-MM-dd");
  const found = games.filter(g => {
    const start = Date.parse(g.game_start_time);
    if (bet.league && g.league !== bet.league) return false;
    if (bet.settled && start > now) return false;
    if (day ? format(g.game_start_time, "yyyy-MM-dd") !== day : !bet.settled && start < now - DAY_MS / 2) return false;
    // Slips don't always list the away team first
    return (teamFits(g.home_team, bet.homeTeam, g.league) && teamFits(g.away_team, bet.awayTeam, g.league))
      || (teamFits(g.home_team, bet.awayTeam, g.league) && teamFits(g.away_team, bet.homeTeam, g.league));
  });
  return found.length === 1 ? found[0] : null;
}

/** Turns one scanned bet into something a person can check and save. */
export function readScannedBet(raw: ScannedBet, key: string, games: KnownGame[], now: number): ImportedBet {
  const betType = BET_TYPES.find(t => t === raw.betType) ?? "prop";
  const rawLeague = text(raw.league, 20).toUpperCase();
  const league = LEAGUES.find(l => l === rawLeague) ?? null;
  const homeTeam = text(raw.homeTeam, 100);
  const awayTeam = text(raw.awayTeam, 100);
  const odds = number(raw.odds);
  const stake = number(raw.stake);
  const payout = number(raw.payout);
  const line = number(raw.line);
  const result = text(raw.result, 20).toLowerCase();
  const placed = denverTime(raw.placedAt);
  const placedAt = placed && Date.parse(placed) <= now + DAY_MS ? new Date(Math.min(Date.parse(placed), now)).toISOString() : null;

  const straight = betType === "moneyline" || betType === "spread" || betType === "total";
  const game = straight ? findGame({ league, homeTeam, awayTeam, gameDate: denverTime(raw.gameDate), settled: result !== "" && result !== "pending" }, games, now) : null;

  let side: ImportedBet["side"] = null;
  if (betType === "total") {
    const ou = text(raw.overUnder, 10).toLowerCase();
    side = ou === "over" || ou === "under" ? ou : null;
  } else if (game) {
    const pick = text(raw.pickTeam, 100);
    const home = !!pick && teamFits(game.home_team, pick, game.league);
    const away = !!pick && teamFits(game.away_team, pick, game.league);
    side = home === away ? null : home ? "home" : "away";
  }
  // Without a sure side and line the score can't grade it
  const gradable = !!game && !!side && (betType === "moneyline" || line !== null);

  const cashedOut = result === "cashed_out";
  const status: BetStatus = cashedOut
    ? payout === null || stake === null ? "pending" : payout > stake ? "won" : payout < stake ? "lost" : "push"
    : result === "won" || result === "lost" || result === "push" ? result
    : result === "void" ? "cancelled" : "pending";

  return {
    key,
    matchTitle: gradable ? `${game.away_team} @ ${game.home_team}`
      : text(raw.matchTitle, 200) || (awayTeam && homeTeam ? `${awayTeam} @ ${homeTeam}` : betType === "parlay" ? "Parlay" : ""),
    league: gradable ? game.league : league,
    betType,
    selection: text(raw.selection, 200),
    odds: odds !== null && Math.abs(odds) >= 100 ? Math.round(odds) : null,
    stake: stake !== null && stake > 0 ? stake : null,
    payout: payout !== null && payout >= 0 ? payout : null,
    status,
    sportsbook: bookName(raw.sportsbook),
    placedAt,
    side: gradable ? side : null,
    line: gradable && betType !== "moneyline" ? line : null,
    game: gradable ? game : null,
    bonusBet: raw.bonusBet === true,
    cashedOut,
    unsure: raw.confidence === "low",
    parlay: betType === "parlay" ? readLegs(raw) : null,
  };
}

/** What still has to be filled in before the bet can be saved. */
export function missingFields(bet: ImportedBet): string[] {
  return [
    !bet.matchTitle && "game", !bet.selection && "pick", bet.odds === null && "odds", bet.stake === null && "stake",
  ].filter((f): f is string => !!f);
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** Profit for a settled bet. The sportsbook's own payout wins over the math, since boosts change it. */
export function importedProfit(bet: ImportedBet): number | null {
  if (bet.stake === null || bet.status === "pending") return null;
  if (bet.cashedOut && bet.payout !== null) return cents(bet.payout - bet.stake);
  if (bet.status === "lost") return -bet.stake;
  if (bet.status !== "won") return 0;
  if (bet.payout !== null && bet.payout > bet.stake) return cents(bet.payout - bet.stake);
  return bet.odds === null ? null : cents(bet.stake * (toDecimalOdds(bet.odds) - 1));
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9.+-]+/g, " ").trim();
const betLine = (b: UserBet) => (b.line === null || b.line === undefined ? null : Number(b.line));

function isSameBet(bet: ImportedBet, saved: UserBet): boolean {
  if (saved.bet_type !== bet.betType) return false;
  if (Math.abs(Number(saved.stake) - (bet.stake ?? -1)) > 0.005) return false;
  if (Math.round(Number(saved.odds_at_placement)) !== bet.odds) return false;
  if (bet.sportsbook && saved.sportsbook && bookName(saved.sportsbook) !== bet.sportsbook) return false;
  if (bet.game && saved.odds_event_id) {
    return saved.odds_event_id === bet.game.event_id
      && (bet.betType === "moneyline" || betLine(saved) === bet.line)
      && (!saved.selection_side || saved.selection_side === bet.side);
  }
  if (bet.placedAt && Math.abs(Date.parse(saved.placed_at) - Date.parse(bet.placedAt)) > 7 * DAY_MS) return false;
  return words(saved.selection) === words(bet.selection);
}

/**
 * Decides per bet whether it is new, already tracked, or tracked and now settled. Each saved
 * bet answers for one imported bet, so placing the same bet twice still counts as two.
 */
export function planImport(bets: ImportedBet[], saved: UserBet[]): Map<string, ImportAction> {
  const left = [...saved];
  const plan = new Map<string, ImportAction>();
  for (const bet of bets) {
    const i = left.findIndex(s => isSameBet(bet, s));
    if (i < 0) { plan.set(bet.key, { kind: "new" }); continue; }
    const [match] = left.splice(i, 1);
    plan.set(bet.key, match.status === "pending" && bet.status !== "pending"
      ? { kind: "update", betId: match.id } : { kind: "tracked" });
  }
  return plan;
}

const fingerprint = (b: ImportedBet) =>
  [b.sportsbook, b.betType, words(b.matchTitle), words(b.selection), b.odds, b.stake, b.placedAt?.slice(0, 10)].join("|");

/**
 * Joins bets from several screenshots. Scrolling screenshots overlap, so a bet seen again in
 * another picture counts once; twice in the same picture counts twice.
 */
export function mergeScreens(screens: ImportedBet[][]): ImportedBet[] {
  const merged: ImportedBet[] = [];
  const counts = new Map<string, number>();
  for (const screen of screens) {
    const here = new Map<string, number>();
    for (const bet of screen) {
      const id = fingerprint(bet);
      const seen = (here.get(id) ?? 0) + 1;
      here.set(id, seen);
      if (seen > (counts.get(id) ?? 0)) { counts.set(id, seen); merged.push(bet); }
    }
  }
  return merged;
}

/** The row to save. Call only when missingFields is empty. */
export function toBetRow(bet: ImportedBet, userId: string, now: number) {
  const stake = bet.stake!;
  const profit = importedProfit(bet);
  const nowIso = new Date(now).toISOString();
  const notes = [
    `Imported from ${bet.sportsbook ?? "a sportsbook"} screenshot`,
    bet.cashedOut && "Cashed out",
    !bet.placedAt && "Date placed not shown",
  ].filter(Boolean).join(". ");
  return {
    user_id: userId,
    match_id: bet.game?.event_id ?? `import-${now}-${bet.key}`,
    match_title: bet.matchTitle,
    league: bet.league,
    bet_type: bet.betType,
    selection: bet.selection,
    odds_at_placement: bet.odds!,
    stake,
    potential_payout: bet.status === "won" && profit !== null ? cents(stake + profit) : cents(stake * toDecimalOdds(bet.odds)),
    sportsbook: bet.sportsbook,
    status: bet.status,
    result_profit: profit,
    settled_at: bet.status === "pending" ? null : nowIso,
    placed_at: bet.placedAt ?? nowIso,
    notes,
    odds_event_id: bet.game?.event_id ?? null,
    selection_side: bet.side,
    line: bet.line,
    home_team: bet.game?.home_team ?? null,
    away_team: bet.game?.away_team ?? null,
    game_start_time: bet.game?.game_start_time ?? null,
    ...(bet.parlay ? { parlay_details: bet.parlay as unknown as Json } : {}),
  };
}
