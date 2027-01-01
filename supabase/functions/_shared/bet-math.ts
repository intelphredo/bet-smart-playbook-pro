/**
 * Pure betting math shared by the server functions. No Deno or network calls here, so the
 * app's test suite covers it (src/utils/betting/__tests__/betMath.test.ts).
 */

export type BetSide = "home" | "away" | "draw" | "over" | "under";
export type BetResult = "won" | "lost" | "push";

export interface TrackedBet {
  bet_type: string;
  selection: string;
  selection_side?: string | null;
  line?: number | null;
  league?: string | null;
}

export interface FeedEvent {
  id: string;
  home_team: string;
  away_team: string;
  commence_time: string;
  bookmakers?: Array<{
    key: string;
    title?: string;
    last_update?: string;
    markets?: Array<{ key: string; last_update?: string; outcomes: Array<{ name: string; price: number; point?: number }> }>;
  }>;
}

const SOCCER = new Set(["SOCCER", "EPL", "LA_LIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1", "MLS", "CHAMPIONS_LEAGUE"]);
export const isSoccer = (league?: string | null) => SOCCER.has(league ?? "");

export function toDecimal(american: number): number {
  return american > 0 ? 1 + american / 100 : 1 + 100 / Math.abs(american);
}

export function profitOnWin(stake: number, american: number): number {
  return Math.round(stake * (toDecimal(american) - 1) * 100) / 100;
}

export function normalizeTeam(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(fc|cf|sc|afc)\b/g, "")
    .replace(/^la clippers$/, "los angeles clippers")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Same team. A bare nickname ("Broncos") matches the end of the full name. */
export function sameTeam(a: string, b: string): boolean {
  const x = normalizeTeam(a);
  const y = normalizeTeam(b);
  if (!x || !y) return false;
  return x === y || x.endsWith(` ${y}`) || y.endsWith(` ${x}`);
}

/** Which side a bet is on. Null when the text doesn't clearly name one team. */
export function betSide(bet: TrackedBet, home: string, away: string): BetSide | null {
  if (bet.selection_side) return bet.selection_side as BetSide;
  const text = bet.selection.toLowerCase();
  if (bet.bet_type === "total") {
    const over = /\bover\b/.test(text);
    const under = /\bunder\b/.test(text);
    return over === under ? null : over ? "over" : "under";
  }
  if (/^\s*draw\b/.test(text)) return "draw";
  // Drop a trailing spread or price: "Broncos -3.5" -> "Broncos"
  const team = bet.selection.replace(/\s*[+-]?\d+(\.\d+)?\s*$/, "").replace(/\s+win$/i, "");
  const isHome = sameTeam(team, home) || /^home\b/i.test(team);
  const isAway = sameTeam(team, away) || /^away\b/i.test(team);
  return isHome === isAway ? null : isHome ? "home" : "away";
}

export function betLine(bet: TrackedBet): number | null {
  if (bet.line !== null && bet.line !== undefined) return Number(bet.line);
  const m = bet.bet_type === "total"
    ? bet.selection.match(/(\d+(?:\.\d+)?)/)
    : bet.selection.match(/([+-]\d+(?:\.\d+)?)\s*$/);
  return m ? Number(m[1]) : null;
}

/** Grade against the final score. Null when the bet can't be read with certainty. */
export function gradeBet(
  bet: TrackedBet, home: string, away: string, homeScore: number, awayScore: number,
): BetResult | null {
  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return null;
  const side = betSide(bet, home, away);
  if (!side) return null;
  const byMargin = (margin: number): BetResult => (margin > 0 ? "won" : margin < 0 ? "lost" : "push");
  const homeMargin = homeScore - awayScore;

  if (bet.bet_type === "moneyline") {
    if (side === "draw") return homeMargin === 0 ? "won" : "lost";
    if (side !== "home" && side !== "away") return null;
    // Soccer moneylines are three-way, so a tie loses. Elsewhere a tie is refunded.
    if (homeMargin === 0) return isSoccer(bet.league) ? "lost" : "push";
    return byMargin(side === "home" ? homeMargin : -homeMargin);
  }
  const line = betLine(bet);
  if (line === null) return null;
  if (bet.bet_type === "spread" && (side === "home" || side === "away")) {
    return byMargin((side === "home" ? homeMargin : -homeMargin) + line);
  }
  if (bet.bet_type === "total" && (side === "over" || side === "under")) {
    const diff = homeScore + awayScore - line;
    return byMargin(side === "over" ? diff : -diff);
  }
  return null;
}

/** Fair probability per side: the lower of the proportional and power methods. */
export function fairProbabilities(prices: number[]): number[] | null {
  if (prices.length < 2 || prices.some((p) => !Number.isFinite(p) || p <= 1)) return null;
  const implied = prices.map((p) => 1 / p);
  const margin = implied.reduce((a, b) => a + b, 0);
  if (margin < 1 || margin > 1.15) return null;
  let lo = 0.5;
  let hi = 3;
  for (let i = 0; i < 60; i++) {
    const k = (lo + hi) / 2;
    if (implied.reduce((a, p) => a + Math.pow(p, k), 0) > 1) lo = k;
    else hi = k;
  }
  const k = (lo + hi) / 2;
  return implied.map((p) => Math.min(p / margin, Math.pow(p, k)));
}

export interface ClosingPrice {
  /** Pinnacle's American price on the same side */
  odds: number;
  line: number | null;
  /** Fair probability at the close */
  fairProbability: number;
}

/** Pinnacle's current price on the side of this bet. */
export function pinnaclePrice(event: FeedEvent, bet: TrackedBet): ClosingPrice | null {
  const book = event.bookmakers?.find((b) => b.key === "pinnacle");
  const key = { moneyline: "h2h", spread: "spreads", total: "totals" }[bet.bet_type];
  const outcomes = book?.markets?.find((m) => m.key === key)?.outcomes;
  const side = betSide(bet, event.home_team, event.away_team);
  if (!outcomes || !side) return null;

  const sideOf = (name: string): BetSide | null =>
    name === event.home_team ? "home" : name === event.away_team ? "away"
      : name === "Draw" ? "draw" : name === "Over" ? "over" : name === "Under" ? "under" : null;
  const i = outcomes.findIndex((o) => sideOf(o.name) === side);
  const fair = fairProbabilities(outcomes.map((o) => toDecimal(o.price)));
  if (i < 0 || !fair) return null;
  return { odds: outcomes[i].price, line: outcomes[i].point ?? null, fairProbability: fair[i] };
}

/**
 * Closing line value: expected profit % of the price taken, judged by Pinnacle's fair
 * closing probability. Null when the line itself moved, because -3 and -4.5 are
 * different bets; the closing line is stored so the move can still be seen.
 */
export function closingLineValue(oddsTaken: number, line: number | null, close: ClosingPrice): number | null {
  if ((line ?? null) !== (close.line ?? null)) return null;
  return Math.round((toDecimal(oddsTaken) * close.fairProbability - 1) * 10000) / 100;
}

/** Hours after the start when a game could first be over, so unfinished games cost no credits. */
const MIN_GAME_HOURS: Record<string, number> = { NFL: 2.8, NCAAF: 3, NBA: 2, NCAAB: 1.75, NHL: 2.25, MLB: 2, WNBA: 1.75 };
const SCORES_KEPT_HOURS = 72;

/** True while a final score may exist and the scores feed still lists it (three days). */
export function mayBeFinal(startTime: string | null | undefined, league: string | null | undefined, now: number): boolean {
  const hours = (now - Date.parse(startTime ?? "")) / 3600_000;
  return hours >= (MIN_GAME_HOURS[league ?? ""] ?? 2.5) && hours <= SCORES_KEPT_HOURS;
}

export interface ScoreEvent {
  id: string;
  completed: boolean;
  home_team: string;
  away_team: string;
  scores: Array<{ name: string; score: string }> | null;
}

export interface FinalScore {
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
}

/** The final score, or null when the game isn't over or a score is missing. */
export function finalScore(event: ScoreEvent): FinalScore | null {
  if (!event.completed) return null;
  const read = (team: string) => {
    const raw = event.scores?.find((s) => s.name === team)?.score;
    return raw === undefined || raw === null || raw === "" ? NaN : Number(raw);
  };
  const homeScore = read(event.home_team);
  const awayScore = read(event.away_team);
  if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return null;
  return { home: event.home_team, away: event.away_team, homeScore, awayScore };
}

/** Saved picks carry this id. Change it if the rule changes, so records never mix. */
export const PICK_ALGORITHM_ID = "price-edge-v1";
const MIN_EDGE_PERCENT = 2;
/** Gaps this big are nearly always an old or mistaken price, so they never count as a pick. */
const MAX_EDGE_PERCENT = 10;
const MAX_QUOTE_AGE_MS = 5 * 60_000;

export interface Pick {
  betType: "moneyline" | "spread" | "total";
  side: BetSide;
  line: number | null;
  selection: string;
  book: string;
  /** American price at the book */
  odds: number;
  fairProbability: number;
  edgePercent: number;
}

const PICK_MARKETS = [["h2h", "moneyline"], ["spreads", "spread"], ["totals", "total"]] as const;

/** True when a bet on `offered` can never do worse than the same bet on `target`, and isn't suspiciously far from it. */
function isComparable(name: string, offered: number | undefined, target: number | undefined, league: string): boolean {
  if (offered === undefined || target === undefined) return offered === target;
  const gain = name === "Over" ? target - offered : offered - target;
  return gain >= 0 && gain <= (league === "NHL" || league === "MLB" ? 0.5 : 1.5);
}

export interface Offer extends Pick {
  /** The book's key in the odds feed */
  bookId: string;
  /** Pinnacle's number on the same side */
  sharpLine: number | null;
}

/**
 * Every price on an upcoming game that can be judged against Pinnacle's: on the same number, or
 * one that can only do better (Over 44 against Pinnacle's Over 44.5), with both under 5 minutes old.
 */
export function findOffers(event: FeedEvent, now: number, league = ""): Offer[] {
  if (!(Date.parse(event.commence_time) > now)) return [];
  const pinnacle = event.bookmakers?.find((b) => b.key === "pinnacle");
  const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  const offers: Offer[] = [];

  for (const [key, betType] of PICK_MARKETS) {
    const quote = (book?: NonNullable<FeedEvent["bookmakers"]>[number]) => {
      const market = book?.markets?.find((m) => m.key === key);
      const age = now - Date.parse(market?.last_update ?? book?.last_update ?? "");
      return market && age <= MAX_QUOTE_AGE_MS ? market.outcomes : null;
    };
    const sharp = quote(pinnacle);
    const fair = sharp && fairProbabilities(sharp.map((o) => toDecimal(o.price)));
    if (!sharp || !fair) continue;

    for (const book of event.bookmakers ?? []) {
      const outcomes = book.key === "pinnacle" ? null : quote(book);
      if (!outcomes || outcomes.length !== sharp.length) continue;
      sharp.forEach((target, i) => {
        const offer = outcomes.find((o) => o.name === target.name && isComparable(o.name, o.point, target.point, league));
        const side: BetSide | null = target.name === event.home_team ? "home" : target.name === event.away_team ? "away"
          : target.name === "Over" ? "over" : target.name === "Under" ? "under" : target.name === "Draw" ? "draw" : null;
        if (!offer || !side) return;
        offers.push({
          betType, side, line: offer.point ?? null, sharpLine: target.point ?? null,
          selection: offer.point === undefined ? target.name
            : betType === "total" ? `${target.name} ${offer.point}` : `${target.name} ${signed(offer.point)}`,
          book: book.title ?? book.key, bookId: book.key, odds: offer.price, fairProbability: fair[i],
          edgePercent: Math.round((fair[i] * toDecimal(offer.price) - 1) * 10000) / 100,
        });
      });
    }
  }
  return offers;
}

/** The best bet on an upcoming game, or null. It must pay 2% to 10% more than Pinnacle's fair price. */
export function findPick(event: FeedEvent, now: number, league = ""): Pick | null {
  let best: Offer | null = null;
  for (const offer of findOffers(event, now, league)) {
    if (!(offer.edgePercent >= MIN_EDGE_PERCENT && offer.edgePercent < MAX_EDGE_PERCENT)) continue;
    if (!best || offer.edgePercent > best.edgePercent) best = offer;
  }
  if (!best) return null;
  const { bookId: _bookId, sharpLine: _sharpLine, ...pick } = best;
  return pick;
}

export interface OpeningRow {
  event_id: string;
  book_id: string;
  book_name: string;
  league: string;
  home_team: string;
  away_team: string;
  game_start_time: string;
  home_price: number | null;
  away_price: number | null;
  home_spread: number | null;
  home_spread_price: number | null;
  away_spread_price: number | null;
  total: number | null;
  over_price: number | null;
  under_price: number | null;
}

/** One row per book for games that haven't started. A market counts only when both sides are priced. */
export function openingRows(events: Array<FeedEvent & { league: string }>, now: number): OpeningRow[] {
  return events.filter((e) => Date.parse(e.commence_time) > now).flatMap((e) =>
    (e.bookmakers ?? []).flatMap((book) => {
      const pair = (market: string, a: string, b: string) => {
        const outcomes = book.markets?.find((m) => m.key === market)?.outcomes;
        const first = outcomes?.find((o) => o.name === a);
        const second = outcomes?.find((o) => o.name === b);
        return first?.price && second?.price ? { first, second } : null;
      };
      const ml = pair("h2h", e.home_team, e.away_team);
      const spread = pair("spreads", e.home_team, e.away_team);
      const total = pair("totals", "Over", "Under");
      if (!ml && !spread && !total) return [];
      return [{
        event_id: e.id, book_id: book.key, book_name: book.title ?? book.key, league: e.league,
        home_team: e.home_team, away_team: e.away_team, game_start_time: e.commence_time,
        home_price: ml?.first.price ?? null, away_price: ml?.second.price ?? null,
        home_spread: spread?.first.point ?? null,
        home_spread_price: spread?.first.price ?? null, away_spread_price: spread?.second.price ?? null,
        total: total?.first.point ?? null,
        over_price: total?.first.price ?? null, under_price: total?.second.price ?? null,
      }];
    })
  );
}
