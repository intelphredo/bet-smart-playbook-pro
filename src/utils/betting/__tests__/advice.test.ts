import { describe, expect, it } from "vitest";
import { BetSlipItem, UserBet } from "@/types/betting";
import { Match } from "@/types/sports";
import { betHabits } from "@/utils/betting/betHabits";
import { boostedBet, luckRange, parlayCost } from "@/utils/betting/calculators";
import { findMiddles } from "@/utils/betting/lineShopping";
import { getOddsRangeBreakdown } from "@/utils/betting/performanceAnalyzer";
import { checkPrice, parlayEvPercent, safeStakePercent } from "@/utils/betting/priceCheck";

const now = Date.parse("2027-01-01T20:00:00Z");
const quote = (id: string, home: number, away: number, total = 44.5, age = 1) => ({
  homeWin: home, awayWin: away, updatedAt: new Date(now - age * 60_000).toISOString(),
  sportsbook: { id, name: id, logo: "", isAvailable: true },
  totals: { total, overOdds: 1.91, underOdds: 1.91 },
});
const game = (...liveOdds: ReturnType<typeof quote>[]) => ({
  id: "g1", league: "NFL", startTime: "2027-01-02T20:00:00Z", status: "scheduled", odds: { homeWin: 0, awayWin: 0 }, liveOdds,
  homeTeam: { id: "h", name: "Denver Broncos", shortName: "DEN", logo: "" }, awayTeam: { id: "a", name: "Kansas City Chiefs", shortName: "KC", logo: "" },
}) as Match;
const item = (odds: number, extra: Partial<BetSlipItem> = {}): BetSlipItem => ({
  matchId: "g1", matchTitle: "Chiefs @ Broncos", betType: "moneyline", selection: "Denver Broncos", odds,
  tracking: { side: "home", homeTeam: "Denver Broncos", awayTeam: "Kansas City Chiefs", startTime: "2027-01-02T20:00:00Z" }, ...extra,
});

describe("price check", () => {
  const m = game(quote("pinnacle", 1.952, 1.952), quote("fanduel", 1.87, 1.95), quote("betmgm", 2.1, 1.8));
  it("says what a price costs, and who pays more", () => {
    const check = checkPrice(item(-115), [m], now)!;
    expect(check.fairPrice).toBeCloseTo(2, 2);
    expect(check.evPercent).toBeCloseTo(-6.5, 1);
    expect(check.better).toEqual({ book: "betmgm", price: 2.1 });
    expect(checkPrice(item(110), [m], now)!.evPercent).toBeCloseTo(5, 1);
    expect(checkPrice(item(110), [m], now)!.better).toBeNull();
  });
  it("stays quiet when it can't know", () => {
    expect(checkPrice(item(110, { betType: "prop" }), [m], now)).toBeNull();
    expect(checkPrice(item(110), [game(quote("pinnacle", 1.95, 1.95, 44.5, 30))], now)).toBeNull();
    expect(checkPrice(item(110), [m], now + 48 * 3600_000)).toBeNull();
    expect(checkPrice(item(-110, { betType: "total", tracking: { ...item(1).tracking!, side: "over", line: 45.5 } }), [m], now)).toBeNull();
  });
  it("multiplies the cost of every parlay leg", () => {
    const leg = (id: string) => item(-110, { matchId: id });
    const check = { evPercent: -4.5, fairPrice: 2, fairProbability: 0.5, better: null };
    expect(parlayEvPercent([leg("a"), leg("b"), leg("c"), leg("d")], [check, check, check, check])).toBeCloseTo(-16.8, 1);
    expect(parlayEvPercent([leg("a"), leg("a")], [check, check])).toBeNull(); // same game: legs aren't independent
    expect(parlayEvPercent([leg("a"), leg("b")], [check, null])).toBeNull();
  });
  it("never suggests a bet without an edge, or over 1%", () => {
    expect(safeStakePercent(-2, 2)).toBe(0);
    expect(safeStakePercent(3, 3.3)).toBeCloseTo(0.326, 3);
    expect(safeStakePercent(9, 1.5)).toBe(1);
  });
});

describe("betting habits", () => {
  const bet = (x: Partial<UserBet>) => ({ id: Math.random().toString(), stake: 10, status: "pending", bet_type: "moneyline", sportsbook: "FanDuel", selection: "Iowa", placed_at: "2027-01-01T18:00:00Z", ...x }) as UserBet;
  const ids = (bets: UserBet[], bankroll: number | null = 1000) => betHabits(bets, bankroll).map(h => h.id);
  it("flags parlays, big bets and bets it can't price", () => {
    const habits = betHabits([bet({ bet_type: "parlay", stake: 100 }), bet({ bet_type: "prop", stake: 100, status: "won", result_profit: 170 })], 1000);
    expect(habits.map(h => h.id)).toEqual(["parlays", "size", "unchecked", "sample"]);
    expect(habits[0].text).toContain("$18 instead of $5");
  });
  it("never calls a few wins a strength", () => {
    const wins = Array.from({ length: 4 }, () => bet({ status: "won", result_profit: 9 }));
    expect(betHabits(wins, 1000).some(h => h.kind === "good")).toBe(false);
  });
  it("spots bigger bets right after a loss", () => {
    const lost = bet({ status: "lost", settled_at: "2027-01-01T19:00:00Z" });
    expect(ids([lost, bet({ stake: 20, placed_at: "2027-01-01T19:10:00Z" }), bet({ stake: 25, placed_at: "2027-01-01T19:40:00Z" })])).toContain("chasing");
    expect(ids([lost, bet({ stake: 20, placed_at: "2027-01-01T22:10:00Z" }), bet({ stake: 25, placed_at: "2027-01-01T18:40:00Z" })])).not.toContain("chasing");
  });
  it("asks for a bankroll instead of assuming one, and reads American odds", () => {
    expect(ids([bet({ stake: 500 })], null)).toContain("bankroll");
    expect(getOddsRangeBreakdown([bet({ odds_at_placement: 170 }), bet({ odds_at_placement: -150 })]).map(r => r.range)).toEqual(["Favorites", "Slight Underdogs"]);
  });
});

it("finds a middle and how often it must hit", () => {
  const [m] = findMiddles([game(quote("fanduel", 1.9, 1.9, 44.5), quote("betmgm", 1.9, 1.9, 47.5), quote("pinnacle", 1.9, 1.9, 50.5))], { now });
  expect(m.legs.map(l => `${l.side.selection} ${l.book}`)).toEqual(["Over 44.5 fanduel", "Under 47.5 betmgm"]);
  expect(m.gap).toBe(3);
  expect(m.breakEvenPercent).toBeCloseTo(4.71, 1);
  // At exactly that rate the wins pay for the losses
  expect((m.breakEvenPercent / 100) * m.bothWinPercent).toBeCloseTo((1 - m.breakEvenPercent / 100) * m.costPercent, 5);
});

it("calculates boosts, parlay cost and luck", () => {
  const boost = boostedBet(3, 30, 1 / 3.2)!;
  expect(boost.boosted).toBeCloseTo(3.6);
  expect(boost.evPercent).toBeCloseTo(12.5);
  expect(parlayCost(4, 4.5)!.parlayPercent).toBeCloseTo(16.8, 1);
  const luck = luckRange(200, 1.909, 3, 10)!;
  expect(luck.mean).toBeCloseTo(60);
  expect(luck.chanceOfLoss).toBeGreaterThan(0.3);
  expect(luck.chanceOfLoss).toBeLessThan(0.35);
});
