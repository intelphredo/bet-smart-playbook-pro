import { describe, expect, it } from "vitest";
import { LiveOdds, Match } from "@/types/sports";
import { devigMultiplicative, devigPower, fairProbabilities, findSharpEdges, hasFreshSharpPrice, withoutSharpBook } from "../sharpLine";
import { attachRealOdds, hasRealOdds, toAmericanOdds, toDecimalOdds, valueAtPrice } from "../realOdds";

const NOW = Date.parse("2027-01-10T18:00:00Z");
const quote = (id: string, over: Partial<LiveOdds> = {}): LiveOdds => ({
  homeWin: 1.909, awayWin: 1.909, updatedAt: "2027-01-10T17:58:00Z",
  sportsbook: { id, name: id, logo: "", isAvailable: true }, ...over,
});
const game = (liveOdds: LiveOdds[], over: Partial<Match> = {}): Match => ({
  id: "g1", league: "NFL", startTime: "2027-01-10T21:00:00Z", status: "scheduled",
  homeTeam: { id: "h", name: "Denver Broncos", shortName: "DEN", logo: "" },
  awayTeam: { id: "a", name: "Kansas City Chiefs", shortName: "KC", logo: "" },
  odds: { homeWin: 0, awayWin: 0 }, liveOdds, ...over,
});
const find = (m: Match, o = {}) => findSharpEdges([m], { now: NOW, ...o });

describe("margin removal", () => {
  it("splits an even market 50/50", () => {
    expect(devigMultiplicative([1.909, 1.909])[0]).toBeCloseTo(0.5, 6);
    expect(devigPower([1.909, 1.909])[0]).toBeCloseTo(0.5, 6);
  });
  it("matches hand-worked values for -150 / +130", () => {
    const prices = [toDecimalOdds(-150), toDecimalOdds(130)];
    expect(devigMultiplicative(prices)[0]).toBeCloseTo(0.5798, 4);
    expect(devigPower(prices)[0]).toBeCloseTo(0.584, 3);
    const fair = fairProbabilities(prices)!;
    expect(fair[0]).toBeCloseTo(0.5798, 4); // favorite: multiplicative is lower
    expect(fair[1]).toBeCloseTo(0.416, 3); // underdog: power is lower
  });
  it("rejects missing, impossible or very wide markets", () => {
    expect(fairProbabilities([1.9, 0])).toBeNull();
    expect(fairProbabilities([2.2, 2.2])).toBeNull();
    expect(fairProbabilities([1.5, 1.5])).toBeNull();
  });
});

describe("findSharpEdges", () => {
  it("flags +110 against a fair even-money price as 5% EV", () => {
    const [edge, ...rest] = find(game([quote("pinnacle"), quote("fanduel", { homeWin: 2.1, awayWin: 1.74 })]));
    expect(rest).toHaveLength(0);
    expect(edge).toMatchObject({ bookId: "fanduel", market: "moneyline", selection: "Denver Broncos", suspicious: false });
    expect(edge.evPercent).toBeCloseTo(5, 5);
    expect(edge.fairPrice).toBeCloseTo(2, 5);
    expect(edge.stakePercent).toBe(1); // 1.14% quarter Kelly, capped at 1%
  });
  it("finds nothing when the book charges the same price", () => {
    expect(find(game([quote("pinnacle"), quote("betmgm")]))).toHaveLength(0);
  });
  it("needs a Pinnacle quote", () => {
    expect(find(game([quote("fanduel", { homeWin: 3 }), quote("betmgm")]))).toHaveLength(0);
  });
  it("never compares a worse line", () => {
    const spread = (h: number, price: number) => ({ homeSpread: h, homeSpreadOdds: price, awaySpread: -h, awaySpreadOdds: 1.8 });
    const sharp = quote("pinnacle", { spread: { homeSpread: -3, homeSpreadOdds: 1.95, awaySpread: 3, awaySpreadOdds: 1.95 } });
    expect(find(game([sharp, quote("fanduel", { spread: spread(-3.5, 2.2) })]))).toHaveLength(0);
    const [edge] = find(game([sharp, quote("fanduel", { spread: spread(-3, 2.1) })]));
    expect(edge).toMatchObject({ market: "spread", line: -3, canPush: true, selection: "Denver Broncos -3" });
  });
  it("counts a better number, and warns when it is far off", () => {
    const totals = (total: number, overOdds: number, underOdds = 1.7) => ({ totals: { total, overOdds, underOdds } });
    const sharp = quote("pinnacle", totals(44.5, 1.95, 1.95));
    const [edge] = find(game([sharp, quote("fanduel", totals(44, 2.1))]));
    expect(edge).toMatchObject({ selection: "Over 44", line: 44, sharpLine: 44.5, suspicious: false, canPush: false });
    expect(edge.evPercent).toBeCloseTo(5, 5);
    expect(find(game([sharp, quote("fanduel", totals(45, 2.1))]))).toHaveLength(0);
    expect(find(game([sharp, quote("fanduel", totals(42, 2.1))]))[0].suspicious).toBe(true);
  });
  it("checks totals", () => {
    const [edge] = find(game([
      quote("pinnacle", { totals: { total: 44.5, overOdds: 1.95, underOdds: 1.95 } }),
      quote("betmgm", { totals: { total: 44.5, overOdds: 1.8, underOdds: 2.08 } }),
    ]));
    expect(edge).toMatchObject({ market: "total", selection: "Under 44.5", canPush: false });
    expect(edge.evPercent).toBeCloseTo(4, 5);
  });
  it("skips stale quotes on either side and games that have started", () => {
    const old = { updatedAt: "2027-01-10T17:30:00Z" };
    const soft = { homeWin: 2.1 };
    expect(find(game([quote("pinnacle", old), quote("fanduel", soft)]))).toHaveLength(0);
    expect(find(game([quote("pinnacle"), quote("fanduel", { ...soft, ...old })]))).toHaveLength(0);
    expect(find(game([quote("pinnacle"), quote("fanduel", soft)], { startTime: "2027-01-10T17:00:00Z" }))).toHaveLength(0);
  });
  it("drops an edge once either price passes 5 minutes", () => {
    const at = (updatedAt: string) => game([quote("pinnacle", { updatedAt }), quote("fanduel", { homeWin: 2.1 })]);
    expect(find(at("2027-01-10T17:55:00Z"))).toHaveLength(1);
    expect(hasFreshSharpPrice([at("2027-01-10T17:55:00Z")], NOW)).toBe(true);
    expect(find(at("2027-01-10T17:54:59Z"))).toHaveLength(0);
    expect(hasFreshSharpPrice([at("2027-01-10T17:54:59Z")], NOW)).toBe(false);
  });
  it("does not compare a 3-way price with a 2-way one", () => {
    const sharp = quote("pinnacle", { homeWin: 2.5, awayWin: 2.9, draw: 3.4 });
    expect(find(game([sharp, quote("fanduel", { homeWin: 2.9, awayWin: 2.9 })]))).toHaveLength(0);
    expect(find(game([sharp, quote("fanduel", { homeWin: 2.8, awayWin: 2.7, draw: 3.2 })]))).toHaveLength(1);
  });
  it("marks very large edges as suspicious", () => {
    expect(find(game([quote("pinnacle"), quote("fanduel", { homeWin: 2.5 })]))[0].suspicious).toBe(true);
  });
});

describe("real odds only", () => {
  it("converts American prices", () => {
    expect(toDecimalOdds(120)).toBeCloseTo(2.2);
    expect(toDecimalOdds(-150)).toBeCloseTo(1.6667, 4);
    expect(toDecimalOdds(1.91)).toBe(1.91);
    expect(toDecimalOdds(undefined)).toBe(0);
  });
  it("converts decimals to American for the bet slip", () => {
    expect([1.8, 2.22, 2, 1.909, -125, 130, 0].map(toAmericanOdds)).toEqual([-125, 122, 100, -110, -125, 130, 0]);
  });
  it("reports no EV without a price", () => {
    expect(hasRealOdds({ homeWin: 0, awayWin: 0 })).toBe(false);
    expect(valueAtPrice(0.6, 0).evPercentage).toBeUndefined();
    expect(valueAtPrice(0.55, 2).evPercentage).toBeCloseTo(10);
  });
  it("attaches a listing only when exactly one game matches", () => {
    const espn = game([], { homeTeam: { id: "7", name: "Broncos", shortName: "DEN", logo: "" }, awayTeam: { id: "12", name: "Chiefs", shortName: "KC", logo: "" } });
    const listed = game([quote("fanduel")], { id: "odds-1", odds: { homeWin: 1.9, awayWin: 1.9 } });
    expect(attachRealOdds([espn], [listed])[0]).toMatchObject({ id: "g1", odds: { homeWin: 1.9 } });
    expect(attachRealOdds([espn], [listed, { ...listed, id: "odds-2" }])[0].liveOdds).toEqual([]);
    expect(attachRealOdds([espn], [{ ...listed, startTime: "2027-01-17T21:00:00Z" }])[0].liveOdds).toEqual([]);
    const swapped = { ...listed, homeTeam: listed.awayTeam, awayTeam: listed.homeTeam };
    expect(attachRealOdds([espn], [swapped])[0].liveOdds).toEqual([]);
  });
  it("hides Pinnacle from general screens", () => {
    expect(withoutSharpBook([game([quote("pinnacle"), quote("fanduel")])])[0].liveOdds).toHaveLength(1);
  });
});
