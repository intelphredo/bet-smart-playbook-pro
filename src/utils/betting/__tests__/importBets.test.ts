import { describe, expect, it } from "vitest";
import { gradeBet } from "../../../../supabase/functions/_shared/bet-math";
import { UserBet } from "@/types/betting";
import {
  importedProfit, KnownGame, mergeScreens, missingFields, planImport, readScannedBet, ScannedBet, teamFits, toBetRow,
} from "../importBets";

const NOW = Date.parse("2027-01-02T18:00:00Z");
const game = (event_id: string, league: string, away_team: string, home_team: string, game_start_time: string): KnownGame =>
  ({ event_id, league, away_team, home_team, game_start_time });
const GAMES = [
  game("den", "NFL", "Kansas City Chiefs", "Denver Broncos", "2027-01-03T21:00:00Z"),
  game("tex", "NCAAB", "Texas Tech Red Raiders", "Kansas Jayhawks", "2027-01-03T01:00:00Z"),
  game("past", "NBA", "New York Knicks", "Phoenix Suns", "2027-01-01T02:00:00Z"),
];
const spread: ScannedBet = {
  betType: "spread", selection: "DEN Broncos -3.5", pickTeam: "DEN Broncos", line: -3.5, awayTeam: "KC Chiefs", homeTeam: "DEN Broncos",
  league: "NFL", odds: -110, stake: 20, result: "pending", sportsbook: "FanDuel Sportsbook", placedAt: "2027-01-02T09:30", confidence: "high",
};
const read = (raw: ScannedBet, key = "k") => readScannedBet(raw, key, GAMES, NOW);
const savedBet = (raw: ScannedBet, over: Partial<UserBet> = {}) =>
  ({ id: "s1", ...toBetRow(read(raw), "u", NOW), ...over }) as unknown as UserBet;

describe("teamFits", () => {
  it("accepts nicknames, cities and abbreviations", () => {
    expect(teamFits("Denver Broncos", "DEN Broncos", "NFL")).toBe(true);
    expect(teamFits("Los Angeles Lakers", "LA Lakers", "NBA")).toBe(true);
    expect(teamFits("Iowa Hawkeyes", "Iowa", "NCAAF")).toBe(true);
    expect(teamFits("Denver Broncos", "Denver", "NFL")).toBe(true);
  });
  it("keeps similar schools apart", () => {
    expect(teamFits("Texas Tech Red Raiders", "Texas", "NCAAB")).toBe(false);
    expect(teamFits("Texas Tech Red Raiders", "Texas Longhorns", "NCAAB")).toBe(false);
    expect(teamFits("Michigan State Spartans", "Michigan", "NCAAF")).toBe(false);
    expect(teamFits("Troy Trojans", "USC Trojans", "NCAAF")).toBe(false);
    expect(teamFits("Butler Bulldogs", "Georgia Bulldogs", "NCAAB")).toBe(false);
  });
});

describe("readScannedBet", () => {
  it("ties a straight bet to its game so the grader can settle it", () => {
    const row = toBetRow(read(spread), "u", NOW);
    expect(row).toMatchObject({
      odds_event_id: "den", selection_side: "home", line: -3.5, sportsbook: "FanDuel", status: "pending",
      match_title: "Kansas City Chiefs @ Denver Broncos", placed_at: "2027-01-02T16:30:00.000Z", potential_payout: 38.18,
    });
    expect(gradeBet(row, "Denver Broncos", "Kansas City Chiefs", 24, 20)).toBe("won");
    expect(gradeBet(row, "Denver Broncos", "Kansas City Chiefs", 23, 20)).toBe("lost");
  });
  it("leaves a bet unlinked when the game, side or line isn't certain", () => {
    expect(read({ ...spread, awayTeam: "Las Vegas Raiders" }).game).toBeNull();
    expect(read({ ...spread, pickTeam: undefined }).game).toBeNull();
    expect(read({ ...spread, line: undefined }).game).toBeNull();
    expect(read({ ...spread, betType: "prop" }).game).toBeNull();
    expect(read({ ...spread, gameDate: "2027-01-10" }).game).toBeNull();
    const twice = [...GAMES, game("den2", "NFL", "Kansas City Chiefs", "Denver Broncos", "2027-01-20T21:00:00Z")];
    expect(readScannedBet(spread, "k", twice, NOW).game).toBeNull();
  });
  it("never ties a settled bet to a game that hasn't started", () => {
    expect(read({ ...spread, result: "won" }).game).toBeNull();
    expect(read({ betType: "moneyline", pickTeam: "Suns", homeTeam: "PHX Suns", awayTeam: "NY Knicks", league: "NBA", result: "won" }).game?.event_id).toBe("past");
  });
  it("doesn't invent missing or impossible values", () => {
    const bet = read({ betType: "moneyline", odds: 0, stake: -5, placedAt: "2030-01-01", result: "maybe" });
    expect(bet).toMatchObject({ odds: null, stake: null, placedAt: null, status: "pending" });
    expect(missingFields(bet)).toEqual(["game", "pick", "odds", "stake"]);
  });
});

describe("importedProfit", () => {
  it("uses the sportsbook's payout, then the odds", () => {
    expect(importedProfit(read({ ...spread, result: "won", payout: 41 }))).toBe(21);
    expect(importedProfit(read({ ...spread, result: "won" }))).toBe(18.18);
    expect(importedProfit(read({ ...spread, result: "lost", payout: 0 }))).toBe(-20);
    expect(importedProfit(read({ ...spread, result: "push", payout: 20 }))).toBe(0);
    expect(importedProfit(read({ ...spread, result: "void" }))).toBe(0);
    expect(importedProfit(read(spread))).toBeNull();
  });
  it("handles cash outs", () => {
    const bet = read({ ...spread, result: "cashed_out", payout: 12.5 });
    expect(bet.status).toBe("lost");
    expect(importedProfit(bet)).toBe(-7.5);
  });
});

describe("planImport", () => {
  it("skips tracked bets and settles pending ones", () => {
    expect(planImport([read(spread)], [savedBet(spread)]).get("k")).toEqual({ kind: "tracked" });
    const settled = { ...spread, result: "won" };
    expect(planImport([read(settled)], [savedBet({ ...spread, homeTeam: "" })]).get("k")).toEqual({ kind: "update", betId: "s1" });
    expect(planImport([read(spread)], [savedBet(spread, { stake: 25 })]).get("k")).toEqual({ kind: "new" });
    expect(planImport([read(spread)], [savedBet(spread, { sportsbook: "DraftKings" })]).get("k")).toEqual({ kind: "new" });
  });
  it("matches one saved bet to one imported bet", () => {
    const plan = planImport([read(spread, "a"), read(spread, "b")], [savedBet(spread)]);
    expect([plan.get("a")?.kind, plan.get("b")?.kind]).toEqual(["tracked", "new"]);
  });
});

it("counts overlapping screenshots once and real repeats twice", () => {
  const other = { ...spread, stake: 5 };
  expect(mergeScreens([[read(spread, "1"), read(other, "2")], [read(other, "3")]]).map(b => b.key)).toEqual(["1", "2"]);
  expect(mergeScreens([[read(spread, "1"), read(spread, "2")], [read(spread, "3")]]).map(b => b.key)).toEqual(["1", "2"]);
});
