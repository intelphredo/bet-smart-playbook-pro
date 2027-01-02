import { describe, expect, it } from "vitest";
import { SlipLeg } from "@/types/betting";
import { readScannedBet, toBetRow } from "../importBets";
import { gradeParlay, legsOf, parlayDays } from "../parlays";
import { PeriodScores } from "../periodBets";

const PLACED = "2027-01-01T18:00:00Z";
const game = (away: string, home: string, a: number[], h: number[], over: Partial<PeriodScores> = {}): PeriodScores => ({
  id: away + home, start: "2027-01-01T19:00:00Z", finished: h.length, isFinal: true,
  away: { name: away, score: a.reduce((x, y) => x + y, 0), periods: a }, home: { name: home, score: h.reduce((x, y) => x + y, 0), periods: h }, ...over,
});
const nfl = game("Kansas City Chiefs", "Denver Broncos", [7, 0, 3, 7], [10, 7, 0, 7]); // 17-24
const ncaaf = game("Iowa Hawkeyes", "Notre Dame Fighting Irish", [7, 14, 0], [7, 7, 10], { isFinal: false });
const ncaab = game("UNC Asheville Bulldogs", "High Point Panthers", [40, 30], [30, 45]);
const games = new Map([["NFL", [nfl]], ["NCAAF", [ncaaf]], ["NCAAB", [ncaab]]]);
const typed = (selection: string) => ({ selection, placed_at: PLACED, parlay_details: null });
const leg = (selection: string, over: Partial<SlipLeg> = {}): SlipLeg => ({ selection, league: "NFL", homeTeam: "Denver Broncos", awayTeam: "Kansas City Chiefs", gameDate: null, isProp: false, ...over });
const scanned = (legs: SlipLeg[], complete = true) => ({ selection: "x", placed_at: PLACED, parlay_details: { complete, legs } });

describe("gradeParlay", () => {
  it("wins only when every leg won", () => {
    expect(gradeParlay(typed("Denver Broncos -3.5 + UNC Asheville 1st Half Moneyline"), games)).toEqual({ status: "won", note: "All 2 legs won" });
    expect(gradeParlay(scanned([leg("Broncos -3.5"), leg("Over 40.5"), leg("Denver Broncos")]), games)?.status).toBe("won");
  });
  it("loses on the first lost leg, even with other games still on", () => {
    expect(gradeParlay(typed("Iowa 3rd Quarter Winner + Denver Broncos ML"), games)).toEqual({
      status: "lost", note: "Lost on Iowa 3rd Quarter Winner (Iowa Hawkeyes 0, Notre Dame Fighting Irish 10)",
    });
  });
  it("waits while a leg is open, unreadable or refunded", () => {
    expect(gradeParlay(typed("Denver Broncos + Notre Dame"), games)).toBeNull();
    expect(gradeParlay(scanned([leg("Broncos"), leg("Bo Nix Over 224.5 Passing Yards", { isProp: true })]), games)).toBeNull();
    expect(gradeParlay(scanned([leg("Broncos"), leg("Over 41")]), games)).toBeNull();
  });
  it("never calls a parlay won with hidden legs, but can call it lost", () => {
    expect(gradeParlay(scanned([leg("Broncos"), leg("Over 40.5")], false), games)).toBeNull();
    expect(gradeParlay(scanned([leg("Broncos"), leg("Under 40.5")], false), games)?.status).toBe("lost");
  });
  it("leaves a team with two possible games alone", () => {
    const twice = new Map([["NFL", [nfl, { ...nfl, id: "2", start: "2027-01-02T19:00:00Z" }]]]);
    expect(gradeParlay(typed("Chiefs + Under 10.5"), twice)).toBeNull();
    expect(gradeParlay(typed("Chiefs + Under 10.5"), games)?.status).toBe("lost");
  });
  it("counts runs scored after the home team stopped batting", () => {
    const mlb = game("New York Yankees", "Boston Red Sox", [0, 0, 0, 0, 0, 0, 0, 0, 3], [4, 0, 0, 0, 0, 0, 0, 0]);
    const l = { league: "MLB", homeTeam: "Boston Red Sox", awayTeam: "New York Yankees" };
    expect(gradeParlay(scanned([leg("Over 6.5", l), leg("Yankees +1.5", l)]), new Map([["MLB", [mlb]]]))?.status).toBe("won");
  });
  it("never settles round robins", () => {
    expect(legsOf(typed("Round Robin: Broncos + Chiefs")).legs).toEqual([]);
  });
  it("knows a quarter bet can't be college basketball", () => {
    const both = new Map([...games, ["NCAAB", [ncaab, game("Iowa Hawkeyes", "Purdue Boilermakers", [30, 30], [20, 20])]]]);
    expect(gradeParlay(typed("Iowa 3rd Quarter Winner + UNC Asheville 1st Half Moneyline"), both)?.status).toBe("lost");
  });
  it("waits when the team also plays a game that hasn't started", () => {
    const next = game("Kansas City Chiefs", "Denver Broncos", [], [], { id: "n", start: "2027-01-02T19:00:00Z", isFinal: false, finished: 0 });
    expect(gradeParlay(typed("Chiefs + Broncos -3.5"), new Map([["NFL", [nfl, next]]]))).toBeNull();
    expect(gradeParlay(scanned([leg("Chiefs", { gameDate: "2027-01-02T19:00:00Z" }), leg("Over 1")]), new Map([["NFL", [next]]]))).toBeNull();
  });
  it("looks at dated games once their day has come, and both sides of undated ones", () => {
    const now = Date.parse("2027-01-02T03:00:00Z");
    expect(parlayDays(scanned([leg("Broncos", { gameDate: "2027-01-01T19:00:00Z" }), leg("Over 1", { gameDate: "2027-01-05T19:00:00Z" })]), now)).toEqual(["20270101"]);
    expect(parlayDays(typed("Broncos + Iowa"), now)).toEqual(["20261231", "20270101", "20270102", "20270103"]);
  });
});

describe("parlays from a screenshot", () => {
  const raw = {
    betType: "parlay", selection: "Broncos + Over 44.5", odds: 264, stake: 10, result: "pending", confidence: "high", legCount: 2, allMustWin: true,
    legs: [{ betType: "moneyline", selection: "Denver Broncos", league: "nfl", homeTeam: "Denver Broncos", awayTeam: "Kansas City Chiefs", gameDate: "2027-01-10" }, { betType: "total", selection: "Over 44.5" }],
  };
  const now = Date.parse("2027-01-10T18:00:00Z");
  it("keeps the legs", () => {
    const row = toBetRow(readScannedBet(raw, "k", [], now), "u", now);
    expect(row.parlay_details).toMatchObject({ complete: true, legs: [{ selection: "Denver Broncos", league: "NFL", isProp: false }, { selection: "Over 44.5", league: null }] });
  });
  it("marks hidden legs and round robins as not certain", () => {
    expect(readScannedBet({ ...raw, legCount: 4 }, "k", [], now).parlay?.complete).toBe(false);
    expect(readScannedBet({ ...raw, legCount: undefined }, "k", [], now).parlay?.complete).toBe(false);
    expect(readScannedBet({ ...raw, allMustWin: false }, "k", [], now).parlay).toEqual({ complete: false, legs: [] });
  });
});
