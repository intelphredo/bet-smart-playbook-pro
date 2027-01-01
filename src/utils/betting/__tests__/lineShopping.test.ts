import { describe, expect, it } from "vitest";
import { LiveOdds, Match } from "@/types/sports";
import { findArbitrage, priceBoards } from "../lineShopping";
import { findSharpEdges } from "../sharpLine";

const NOW = Date.parse("2027-01-01T18:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const quote = (id: string, home: number, away: number, extra: Partial<LiveOdds> = {}): LiveOdds =>
  ({ homeWin: home, awayWin: away, updatedAt: ago(1), sportsbook: { id, name: id, logo: "", isAvailable: true }, ...extra }) as LiveOdds;
const spread = (line: number, h: number, a: number) => ({ spread: { homeSpread: line, homeSpreadOdds: h, awaySpread: -line, awaySpreadOdds: a } });
const game = (liveOdds: LiveOdds[], startsIn = 60): Match =>
  ({ id: "g", league: "NFL", homeTeam: { name: "Home" }, awayTeam: { name: "Away" }, startTime: ago(-startsIn), status: "scheduled", liveOdds }) as unknown as Match;

describe("priceBoards", () => {
  it("marks the best price per side and keeps Pinnacle as a reference only", () => {
    const [board] = priceBoards([game([quote("pinnacle", 3, 3), quote("a", 1.9, 2.0), quote("b", 1.95, 1.9)])], "moneyline", { now: NOW });
    expect(board.books.map(b => b.bookId)).toEqual(["a", "b"]);
    expect(board.best.map(b => b?.bookId)).toEqual(["a", "b"]); // away, home
    expect(board.sharp).toBeTruthy();
  });
  it("only calls a price best at the number most books offer", () => {
    const [board] = priceBoards([game([quote("a", 0, 0, spread(-3, 1.91, 1.91)), quote("b", 0, 0, spread(-3, 1.95, 1.87)), quote("c", 0, 0, spread(-2.5, 1.7, 2.3))])], "spread", { now: NOW });
    expect(board.best[1]).toMatchObject({ bookId: "b", side: { line: -3 } });
    expect(board.best[0]).toMatchObject({ bookId: "a", side: { line: 3 } });
  });
  it("leaves out old prices, started games and books the user doesn't have", () => {
    const old = quote("a", 1.9, 2, { updatedAt: ago(6) });
    expect(priceBoards([game([old])], "moneyline", { now: NOW })).toEqual([]);
    expect(priceBoards([game([old])], "moneyline", { now: NOW, maxAgeMinutes: 30 })).toHaveLength(1);
    expect(priceBoards([game([quote("a", 1.9, 2)], -5)], "moneyline", { now: NOW })).toEqual([]);
    expect(priceBoards([game([quote("a", 1.9, 2)])], "moneyline", { now: NOW, books: ["b"] })).toEqual([]);
  });
});

describe("findArbitrage", () => {
  it("finds a pair that pays either way and splits the stake evenly", () => {
    const [find] = findArbitrage([game([quote("a", 2.1, 1.8), quote("b", 1.8, 2.1)])], { now: NOW });
    expect(find.profitPercent).toBeCloseTo(5, 5);
    expect(find.split).toEqual([50, 50]);
    expect(find.legs.map(l => l.bookId)).toEqual(["b", "a"]);
  });
  it("returns the same amount whichever side wins", () => {
    const [find] = findArbitrage([game([quote("a", 3.2, 1.3), quote("b", 2.5, 1.5)])], { now: NOW });
    const [x, y] = find.legs.map((leg, i) => find.split[i] * leg.side.price);
    expect(x).toBeCloseTo(y, 8);
    expect(x).toBeCloseTo(100 + find.profitPercent, 8);
  });
  it("never uses Pinnacle, one book for both sides, or two different numbers", () => {
    expect(findArbitrage([game([quote("pinnacle", 2.2, 1.8), quote("b", 1.8, 2.2)])], { now: NOW })).toEqual([]);
    expect(findArbitrage([game([quote("a", 2.2, 2.2)])], { now: NOW })).toEqual([]);
    expect(findArbitrage([game([quote("a", 0, 0, spread(-3, 2.2, 1.7)), quote("b", 0, 0, spread(-3.5, 1.7, 2.2))])], { now: NOW })).toEqual([]);
  });
  it("shows slightly losing pairs only when asked", () => {
    const match = game([quote("a", 2.0, 1.8), quote("b", 1.8, 1.98)]);
    expect(findArbitrage([match], { now: NOW })).toEqual([]);
    expect(findArbitrage([match], { now: NOW, minProfitPercent: -1.5 })[0].profitPercent).toBeLessThan(0);
  });
});

it("limits sharp edges to the chosen books", () => {
  const match = game([quote("pinnacle", 1.95, 1.95), quote("a", 2.2, 1.7), quote("b", 2.25, 1.7)]);
  expect(findSharpEdges([match], { now: NOW }).map(e => e.bookId)).toEqual(["b", "a"]);
  expect(findSharpEdges([match], { now: NOW, books: ["a"] }).map(e => e.bookId)).toEqual(["a"]);
});
