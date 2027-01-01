import { describe, expect, it } from "vitest";
import { FeedEvent, findPick, gradeBet, PICK_ALGORITHM_ID as SERVER_ID } from "../../../../supabase/functions/_shared/bet-math";
import { Match } from "@/types/sports";
import { pickProfit, PICK_ALGORITHM_ID, recordVerdict, summarizePicks } from "../pickRecord";
import { winChance } from "../winChance";
import { findSharpEdges } from "../sharpLine";

const NOW = Date.parse("2027-01-10T18:00:00Z");
const HOME = "Denver Broncos";
const AWAY = "Kansas City Chiefs";
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
type Row = { ml?: [number, number]; spread?: [number, number, number]; total?: [number, number, number]; age?: number };
const book = (key: string, { ml, spread, total, age = 1 }: Row) => ({
  key, title: key, last_update: ago(age), markets: [
    ...(ml ? [{ key: "h2h", outcomes: [{ name: AWAY, price: ml[1] }, { name: HOME, price: ml[0] }] }] : []),
    ...(spread ? [{ key: "spreads", outcomes: [{ name: HOME, price: spread[1], point: spread[0] }, { name: AWAY, price: spread[2], point: 0 - spread[0] }] }] : []),
    ...(total ? [{ key: "totals", outcomes: [{ name: "Over", price: total[1], point: total[0] }, { name: "Under", price: total[2], point: total[0] }] }] : []),
  ],
});
const event = (...bookmakers: ReturnType<typeof book>[]): FeedEvent =>
  ({ id: "e", home_team: HOME, away_team: AWAY, commence_time: "2027-01-10T21:00:00Z", bookmakers });

describe("findPick", () => {
  const pin = book("pinnacle", { ml: [-120, 110], spread: [-1.5, -105, -105], total: [44.5, -105, -105] });

  it("makes no pick when every price is normal", () => {
    expect(findPick(event(pin, book("fanduel", { ml: [-125, 105], spread: [-1.5, -110, -110], total: [44.5, -110, -110] })), NOW)).toBeNull();
  });
  it("picks the price that beats Pinnacle's fair price, even on an underdog", () => {
    const pick = findPick(event(pin, book("fanduel", { ml: [-130, 122] })), NOW)!;
    expect(pick).toMatchObject({ betType: "moneyline", side: "away", selection: AWAY, book: "fanduel", odds: 122, line: null });
    expect(pick.edgePercent).toBeGreaterThanOrEqual(2);
  });
  it("keeps only the best bet on a game", () => {
    const pick = findPick(event(pin, book("fanduel", { ml: [-130, 122] }), book("betmgm", { spread: [-1.5, 112, -130] })), NOW)!;
    expect(pick).toMatchObject({ betType: "spread", side: "home", line: -1.5, selection: "Denver Broncos -1.5", odds: 112 });
  });
  it("ignores different lines, old prices, huge gaps, started games and games without Pinnacle", () => {
    expect(findPick(event(pin, book("fanduel", { spread: [-2.5, 130, -150] })), NOW)).toBeNull();
    expect(findPick(event(pin, book("fanduel", { ml: [-130, 122], age: 6 })), NOW)).toBeNull();
    expect(findPick(event(book("pinnacle", { ml: [-120, 110], age: 6 }), book("fanduel", { ml: [-130, 122] })), NOW)).toBeNull();
    expect(findPick(event(pin, book("fanduel", { ml: [-130, 160] })), NOW)).toBeNull();
    expect(findPick(event(pin, book("fanduel", { ml: [-130, 122] })), Date.parse("2027-01-10T21:00:01Z"))).toBeNull();
    expect(findPick(event(book("draftkings", { ml: [-120, 110] }), book("fanduel", { ml: [-130, 122] })), NOW)).toBeNull();
  });
  it("takes a better number than Pinnacle's, never a worse or far-off one", () => {
    const sharp = book("pinnacle", { total: [44.5, -105, -105] });
    expect(findPick(event(sharp, book("fanduel", { total: [44, 108, -140] })), NOW, "NFL")).toMatchObject({ selection: "Over 44", line: 44, side: "over" });
    expect(findPick(event(sharp, book("fanduel", { total: [45, -140, 108] })), NOW, "NFL")).toMatchObject({ selection: "Under 45", side: "under" });
    expect(findPick(event(sharp, book("fanduel", { total: [45, 108, -140] })), NOW, "NFL")).toBeNull();
    expect(findPick(event(sharp, book("fanduel", { total: [42.5, 108, -140] })), NOW, "NFL")).toBeNull();
    const puck = book("pinnacle", { total: [6.5, -105, -105] });
    expect(findPick(event(puck, book("fanduel", { total: [6, 108, -140] })), NOW, "NHL")).toMatchObject({ selection: "Over 6" });
    expect(findPick(event(puck, book("fanduel", { total: [5.5, 108, -140] })), NOW, "NHL")).toBeNull();
  });
  it("agrees with the Sharp Edges page on the same prices", () => {
    const quote = (id: string, h: number, a: number) => ({ homeWin: h, awayWin: a, updatedAt: ago(1), sportsbook: { id, name: id, logo: "", isAvailable: true } });
    const match = {
      id: "e", league: "NFL", startTime: "2027-01-10T21:00:00Z", homeTeam: { name: HOME }, awayTeam: { name: AWAY },
      liveOdds: [quote("pinnacle", 1 + 100 / 120, 2.1), quote("fanduel", 1 + 100 / 130, 2.22)],
    } as unknown as Match;
    const [edge] = findSharpEdges([match], { now: NOW });
    const pick = findPick(event(book("pinnacle", { ml: [-120, 110] }), book("fanduel", { ml: [-130, 122] })), NOW)!;
    expect(pick.edgePercent).toBeCloseTo(edge.evPercent, 1);
  });
  it("saves picks the grader can settle", () => {
    const pick = findPick(event(pin, book("betmgm", { total: [44.5, 112, -130] })), NOW)!;
    const row = { bet_type: pick.betType, selection: pick.selection, selection_side: pick.side, line: pick.line, league: "NFL" };
    expect(pick.selection).toBe("Over 44.5");
    expect(gradeBet(row, HOME, AWAY, 24, 21)).toBe("won");
    expect(gradeBet(row, HOME, AWAY, 20, 21)).toBe("lost");
  });
});

describe("pick record", () => {
  const won = (odds: number, clv?: number) => ({ status: "won", odds_at_prediction: odds, clv_percentage: clv });
  const lost = (odds: number) => ({ status: "lost", odds_at_prediction: odds });

  it("uses the same id as the server", () => expect(PICK_ALGORITHM_ID).toBe(SERVER_ID));
  it("counts profit at the real price, so favorites can win often and still lose", () => {
    const s = summarizePicks([won(-300), won(-300), lost(-300)]);
    expect(s.winRate).toBeCloseTo(66.7, 1);
    expect(s.breakEven).toBeCloseTo(75, 5);
    expect(s.units).toBeCloseTo(-1 / 3, 5);
  });
  it("leaves out open picks and picks with no price", () => {
    expect(pickProfit({ status: "pending", odds_at_prediction: 120 })).toBeNull();
    const s = summarizePicks([{ status: "won", odds_at_prediction: null }, { status: "pending", odds_at_prediction: 120 }, { status: "push", odds_at_prediction: 110 }]);
    expect(s).toMatchObject({ graded: 1, wins: 0, losses: 0, pushes: 1, units: 0, open: 1, winRate: null, breakEven: null });
  });
  it("won't call a short hot streak proof", () => {
    expect(recordVerdict(summarizePicks([]))).toMatch(/No results yet/);
    expect(recordVerdict(summarizePicks(Array(50).fill(won(100))))).toMatch(/Too early/);
    const many = (w: number, l: number) => summarizePicks([...Array(w).fill(won(100)), ...Array(l).fill(lost(100))]);
    expect(recordVerdict(many(155, 145))).toMatch(/could still be luck/);
    expect(recordVerdict(many(600, 400))).toMatch(/^Profitable/);
    expect(recordVerdict(many(400, 600))).toMatch(/^Losing/);
  });
  it("averages closing line value", () => {
    expect(summarizePicks([won(100, 3), won(100, -1), won(100)])).toMatchObject({ clvCount: 2, beatClose: 1, averageClv: 1 });
  });
});

describe("winChance", () => {
  const match = (over = {}, quote = {}) => ({
    startTime: "2027-01-10T21:00:00Z",
    liveOdds: [{ homeWin: 1.5, awayWin: 2.8, updatedAt: ago(5), sportsbook: { id: "pinnacle" }, ...quote }], ...over,
  }) as unknown as Match;
  it("reads Pinnacle's price without its margin", () => {
    expect(winChance(match(), NOW)).toMatchObject({ home: 65, away: 35 });
  });
  it("gives nothing rather than a guess", () => {
    expect(winChance(match({}, { sportsbook: { id: "fanduel" } }), NOW)).toBeNull();
    expect(winChance(match({}, { updatedAt: ago(45) }), NOW)).toBeNull();
    expect(winChance(match({ startTime: "2027-01-10T17:00:00Z" }), NOW)).toBeNull();
  });
});
