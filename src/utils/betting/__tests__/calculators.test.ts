import { describe, expect, it } from "vitest";
import { arbitrageStakes, bonusBetHedge, evAndStake, noVig, parseOdds } from "../calculators";
import { betsSince, summarizeBets } from "../betSummary";
import { booksLabel, toBookIds } from "../sportsbooks";

describe("calculators", () => {
  it("reads American and decimal odds and rejects the rest", () => {
    expect(parseOdds("+150")).toBe(2.5);
    expect(parseOdds(" -200 ")).toBe(1.5);
    expect(parseOdds("150")).toBe(2.5);
    expect(parseOdds("1.91")).toBe(1.91);
    for (const bad of ["", "abc", "-50", "+50", "1", "0", "-1.9", "1e3"]) expect(parseOdds(bad)).toBeNull();
  });
  it("removes the margin", () => {
    const r = noVig(1.909090909, 1.909090909)!;
    expect(r.marginPercent).toBeCloseTo(4.76, 2);
    expect(r.probabilities[0]).toBeCloseTo(0.5, 6);
    const uneven = noVig(1.5, 2.7)!;
    expect(uneven.probabilities[0] + uneven.probabilities[1]).toBeCloseTo(1, 10);
    expect(noVig(2.2, 2.2)).toBeNull();
  });
  it("sizes at quarter Kelly and never bets without an edge", () => {
    expect(evAndStake(2.2, 0.5, 1000)).toMatchObject({ evPercent: expect.closeTo(10, 6), stake: expect.closeTo(20.83, 2) });
    expect(evAndStake(1.9, 0.5, 1000)!.stake).toBe(0);
  });
  it("balances both sides", () => {
    const r = arbitrageStakes(2.1, 2.1, 100)!;
    expect(r.stakes).toEqual([50, 50]);
    expect(r.profit).toBeCloseTo(5, 6);
  });
  it("gives the same cash whether the bonus bet wins or loses", () => {
    const r = bonusBetHedge(100, 4, 1.2857142857)!;
    expect(100 * 3 - r.hedgeStake).toBeCloseTo(r.cash, 6);
    expect(r.hedgeStake * (1.2857142857 - 1)).toBeCloseTo(r.cash, 6);
  });
});

describe("bet summary", () => {
  const bet = (status: string, stake: number, result_profit?: number) => ({ status, stake, result_profit }) as never;
  it("counts only graded money", () => {
    expect(summarizeBets([bet("won", 10, 9), bet("lost", 10, -10), bet("push", 10, 0), bet("pending", 50)])).toMatchObject({
      graded: 3, pending: 1, staked: 30, profit: -1, winRate: 50, roi: expect.closeTo(-3.333, 2),
    });
  });
  it("has no rates before anything is graded", () => {
    expect(summarizeBets([bet("pending", 5)])).toMatchObject({ winRate: null, roi: null });
  });
  it("filters by days", () => {
    const now = Date.parse("2027-01-10T00:00:00Z");
    const bets = [{ placed_at: "2027-01-09T00:00:00Z" }, { placed_at: "2026-12-01T00:00:00Z" }];
    expect(betsSince(bets, 7, now)).toHaveLength(1);
    expect(betsSince(bets, null, now)).toHaveLength(2);
  });
});

it("understands sportsbooks saved by name in older versions", () => {
  expect(toBookIds(["Caesars", "fanduel", "PointsBet"])).toEqual(["fanduel", "williamhill_us"]);
  expect(booksLabel([])).toBe("All sportsbooks");
  expect(booksLabel(["fanduel", "betmgm"])).toBe("2 sportsbooks");
});
