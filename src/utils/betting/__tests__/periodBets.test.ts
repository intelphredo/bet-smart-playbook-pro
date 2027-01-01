import { describe, expect, it } from "vitest";
import { toPeriodScores } from "@/services/espnPeriods";
import { daysToCheck } from "@/hooks/usePeriodGrading";
import { UserBet } from "@/types/betting";
import { gameFor, gradePeriodBet, isPeriodBet, PeriodScores, readPeriodPick } from "../periodBets";

const bet = (selection: string, over: Partial<UserBet> = {}) => ({
  bet_type: "prop", selection, match_title: "Iowa @ Notre Dame", league: "NCAAF", placed_at: "2027-01-01T18:22:00Z", ...over,
}) as UserBet;
const event = (away: number[], home: number[], period: number, name = "STATUS_IN_PROGRESS", completed = false) => ({
  id: "1", date: "2027-01-01T17:00Z",
  competitions: [{ status: { period, type: { name, completed } }, competitors: [
    { homeAway: "home", score: String(home.reduce((a, b) => a + b, 0)), team: { displayName: "Notre Dame Fighting Irish" }, linescores: home.map(value => ({ value })) },
    { homeAway: "away", score: String(away.reduce((a, b) => a + b, 0)), team: { displayName: "Iowa Hawkeyes" }, linescores: away.map(value => ({ value })) },
  ] }],
});
const half = toPeriodScores(event([0, 14], [14, 7], 2, "STATUS_HALFTIME"))!;
const final = toPeriodScores(event([0, 14, 3, 0], [14, 7, 0, 10], 4, "STATUS_FINAL", true))!;
const grade = (selection: string, game: PeriodScores = final, over = {}) => gradePeriodBet(bet(selection, over), game)?.status ?? null;

describe("readPeriodPick", () => {
  it("reads the common ways sportsbooks write these", () => {
    expect(readPeriodPick("Iowa 2ND QUARTER WINNER")).toEqual({ unit: "quarter", number: 2, type: "moneyline", team: "Iowa" });
    expect(readPeriodPick("Over 24.5 1st Half Total Points")).toEqual({ unit: "half", number: 1, type: "total", side: "over", line: 24.5 });
    expect(readPeriodPick("1Q Denver Broncos -0.5")).toEqual({ unit: "quarter", number: 1, type: "spread", team: "Denver Broncos", line: -0.5 });
    expect(readPeriodPick("Broncos (1st Half) +3")).toMatchObject({ type: "spread", team: "Broncos", line: 3 });
  });
  it("doesn't read a full-game bet or two periods at once", () => {
    expect(readPeriodPick("Iowa")).toBeNull();
    expect(readPeriodPick("Iowa 1st Quarter / 1st Half")).toBeNull();
  });
});

describe("isPeriodBet", () => {
  it("leaves player props, team totals, parlays and unknown teams alone", () => {
    expect(isPeriodBet(bet("Iowa 2ND QUARTER WINNER"))).toBe(true);
    expect(isPeriodBet(bet("Under 10.5 2nd Quarter"))).toBe(true);
    for (const s of ["CJ Carr 1st Half Over 99.5 Passing Yards", "Iowa 1st Half Over 10.5", "CJ Carr 1st Quarter Touchdown", "Iowa 1st Quarter to score first"]) {
      expect(isPeriodBet(bet(s)), s).toBe(false);
    }
    expect(isPeriodBet(bet("Iowa 2nd Quarter", { bet_type: "parlay" }))).toBe(false);
  });
});

describe("gradePeriodBet", () => {
  it("settles the quarter as soon as it ends, not before", () => {
    expect(grade("Iowa 2ND QUARTER WINNER", toPeriodScores(event([0, 14], [14, 7], 2))!)).toBeNull();
    expect(gradePeriodBet(bet("Iowa 2ND QUARTER WINNER"), half)).toEqual({ status: "won", score: "Iowa Hawkeyes 14, Notre Dame Fighting Irish 7" });
    expect(grade("Notre Dame 2nd Quarter Winner", half)).toBe("lost");
  });
  it("settles halves, spreads and totals", () => {
    expect(grade("Iowa 1st Half +7", half)).toBe("push");
    expect(grade("Iowa 1st Half +7.5", half)).toBe("won");
    expect(grade("Over 34.5 1st Half", half)).toBe("won");
    expect(grade("Under 34.5 1st Half", half)).toBe("lost");
    expect(grade("Notre Dame 2nd Half -6.5")).toBe("won");
  });
  it("leaves ties, overtime halves, mismatched scores and other sports' periods open", () => {
    const tie = toPeriodScores(event([7, 7], [7, 7], 2, "STATUS_HALFTIME"))!;
    expect(grade("Iowa 1st Quarter Winner", tie)).toBeNull();
    const ot = toPeriodScores(event([0, 14, 3, 7, 3], [14, 7, 0, 3, 0], 5, "STATUS_FINAL", true))!;
    expect(grade("Iowa 2nd Half -1.5", ot)).toBeNull();
    expect(grade("Iowa 4th Quarter Winner", ot)).toBe("won");
    expect(grade("Iowa 2nd Quarter Winner", { ...half, away: { ...half.away, score: 17 } })).toBeNull();
    expect(grade("Iowa 2nd Period Winner")).toBeNull();
    expect(grade("Iowa 2nd Quarter Winner", final, { league: "NCAAB" })).toBeNull();
  });
});

it("finds only the right game", () => {
  const b = bet("Iowa 2ND QUARTER WINNER");
  expect(gameFor(b, [half])?.id).toBe("1");
  expect(gameFor(b, [{ ...half, away: { ...half.away, name: "Iowa State Cyclones" } }])).toBeNull();
  expect(gameFor(b, [{ ...half, start: "2026-12-20T17:00Z" }])).toBeNull();
  expect(gameFor(b, [half, { ...half, id: "2" }])).toBeNull();
});

it("asks for the days around each bet, never the future", () => {
  expect(daysToCheck([bet("Iowa 2nd Quarter")], Date.parse("2027-01-01T19:00:00Z"))).toEqual(["20261231", "20270101"]);
  expect(daysToCheck([bet("Iowa 2nd Quarter")], Date.parse("2027-02-01T19:00:00Z"))).toHaveLength(9);
});
