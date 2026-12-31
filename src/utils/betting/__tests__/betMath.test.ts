import { describe, expect, it } from "vitest";
import {
  betLine, betSide, bookMoneyline, finalScore, mayBeFinal, closingLineValue, fairProbabilities, FeedEvent, gradeBet, pinnaclePrice, profitOnWin, sameTeam,
} from "../../../../supabase/functions/_shared/bet-math";
import { fairProbabilities as appFair } from "../sharpLine";
import { summarizeClosingLine } from "../closingLineRecord";
import { BetSlipItemSchema } from "@/lib/validation";

const HOME = "Denver Broncos";
const AWAY = "Kansas City Chiefs";
const bet = (bet_type: string, selection: string, extra = {}) => ({ bet_type, selection, league: "NFL", ...extra });
const grade = (b: ReturnType<typeof bet>, h: number, a: number) => gradeBet(b, HOME, AWAY, h, a);

describe("grading", () => {
  it("grades moneylines", () => {
    expect(grade(bet("moneyline", "Broncos"), 24, 20)).toBe("won");
    expect(grade(bet("moneyline", AWAY), 24, 20)).toBe("lost");
    expect(grade(bet("moneyline", HOME), 20, 20)).toBe("push");
  });
  it("treats a soccer tie as a loss, and a draw bet as a win", () => {
    const epl = { league: "EPL" };
    expect(gradeBet(bet("moneyline", "Arsenal", epl), "Arsenal", "Chelsea", 1, 1)).toBe("lost");
    expect(gradeBet(bet("moneyline", "Draw", epl), "Arsenal", "Chelsea", 1, 1)).toBe("won");
  });
  it("grades spreads from each side", () => {
    expect(grade(bet("spread", "Denver Broncos -3.5"), 24, 20)).toBe("won");
    expect(grade(bet("spread", "Denver Broncos -4"), 24, 20)).toBe("push");
    expect(grade(bet("spread", "Kansas City Chiefs +3.5"), 24, 20)).toBe("lost");
    expect(grade(bet("spread", "Kansas City Chiefs +7"), 24, 20)).toBe("won");
  });
  it("doesn't read a number in a team name as the spread", () => {
    const b = bet("spread", "San Francisco 49ers -3");
    expect(betLine(b)).toBe(-3);
    expect(gradeBet(b, "San Francisco 49ers", "Dallas Cowboys", 27, 20)).toBe("won");
  });
  it("grades totals", () => {
    expect(grade(bet("total", "Over 44.5"), 24, 21)).toBe("won");
    expect(grade(bet("total", "Under 45"), 24, 21)).toBe("push");
  });
  it("never guesses the side", () => {
    // The old check looked for "den" anywhere, so this counted as a Denver bet
    expect(betSide(bet("moneyline", "Golden State"), HOME, AWAY)).toBeNull();
    expect(grade(bet("moneyline", "Someone Else"), 24, 20)).toBeNull();
    expect(sameTeam("LA Clippers", "Los Angeles Clippers")).toBe(true);
    expect(sameTeam("Los Angeles Lakers", "Los Angeles Clippers")).toBe(false);
    expect(sameTeam("Michigan Wolverines", "Michigan State Spartans")).toBe(false);
  });
  it("pays American odds correctly", () => {
    expect(profitOnWin(100, -125)).toBe(80);
    expect(profitOnWin(100, 150)).toBe(150);
  });
});

describe("closing line value", () => {
  const event = (point = -3): FeedEvent => ({
    id: "e", home_team: HOME, away_team: AWAY, commence_time: "",
    bookmakers: [{ key: "pinnacle", markets: [
      { key: "h2h", outcomes: [{ name: AWAY, price: 130 }, { name: HOME, price: -150 }] },
      { key: "spreads", outcomes: [{ name: HOME, price: -105, point }, { name: AWAY, price: -105, point: -point }] },
      { key: "totals", outcomes: [{ name: "Over", price: -110, point: 44.5 }, { name: "Under", price: -110, point: 44.5 }] },
    ] }],
  });
  it("matches the app's fair price math", () => {
    for (const prices of [[1.6667, 2.3], [1.95, 1.95], [2.5, 2.9, 3.4]]) {
      fairProbabilities(prices)!.forEach((p, i) => expect(p).toBeCloseTo(appFair(prices)![i], 8));
    }
  });
  it("is positive when you took a better price than the fair close", () => {
    const close = pinnaclePrice(event(), bet("spread", "Denver Broncos -3"))!;
    expect(close).toMatchObject({ odds: -105, line: -3 });
    expect(closingLineValue(110, -3, close)).toBeCloseTo(5, 5);
    expect(closingLineValue(-110, -3, close)!).toBeLessThan(0);
  });
  it("finds the right side whatever order the feed uses", () => {
    expect(pinnaclePrice(event(), bet("moneyline", "x", { selection_side: "home" }))!.odds).toBe(-150);
    expect(pinnaclePrice(event(), bet("total", "Under 44.5"))!.line).toBe(44.5);
  });
  it("won't compare prices once the line has moved", () => {
    const close = pinnaclePrice(event(-4.5), bet("spread", "Denver Broncos -3"))!;
    expect(close.line).toBe(-4.5);
    expect(closingLineValue(-110, -3, close)).toBeNull();
  });
  it("summarizes the record, including moved lines", () => {
    const b = (clv: number | undefined, extra = {}) => ({ odds_event_id: "e", bet_type: "spread" as const, selection: "Denver Broncos -3", clv_percentage: clv, ...extra });
    expect(summarizeClosingLine([
      b(4), b(-2), b(undefined), b(undefined, { line: -3, closing_line: -4.5 }),
      b(undefined, { selection: "Over 44.5", bet_type: "total" as const, line: 44.5, closing_line: 43 }),
      { ...b(9), odds_event_id: undefined },
    ])).toEqual({ tracked: 5, compared: 2, beat: 1, averageClv: 1, lineMoved: 2, betterNumber: 1 });
  });
});

describe("inputs", () => {
  it("looks for a final score only between a game's shortest length and three days", () => {
    const start = "2027-01-01T01:15:00Z";
    const at = (hours: number) => Date.parse(start) + hours * 3600_000;
    expect(mayBeFinal(start, "NFL", at(2))).toBe(false);
    expect(mayBeFinal(start, "NFL", at(3))).toBe(true);
    expect(mayBeFinal(start, "NFL", at(73))).toBe(false);
    expect(mayBeFinal(null, "NFL", at(3))).toBe(false);
  });

  it("reads a final score only when the game is over and both scores exist", () => {
    const event = {
      id: "1", completed: true, home_team: "Golden State Warriors", away_team: "Houston Rockets",
      scores: [{ name: "Houston Rockets", score: "105" }, { name: "Golden State Warriors", score: "106" }],
    };
    expect(finalScore(event)).toEqual({ home: "Golden State Warriors", away: "Houston Rockets", homeScore: 106, awayScore: 105 });
    expect(finalScore({ ...event, completed: false })).toBeNull();
    expect(finalScore({ ...event, scores: null })).toBeNull();
    expect(finalScore({ ...event, scores: [event.scores[0]] })).toBeNull();
  });

  it("takes the moneyline from the first book that prices both sides", () => {
    const h2h = (...outcomes: Array<{ name: string; price: number }>) => [{ key: "h2h", outcomes }];
    const event = { id: "1", home_team: "A", away_team: "B", commence_time: "", bookmakers: [
      { key: "fanduel", markets: h2h({ name: "A", price: -120 }, { name: "B", price: 102 }) },
      { key: "draftkings", markets: h2h({ name: "A", price: -118 }) },
    ] };
    expect(bookMoneyline(event)).toEqual({ home: -120, away: 102 });
    expect(bookMoneyline({ ...event, bookmakers: [] })).toBeNull();
  });
  it("accepts a tracked bet from the slip", () => {
    const item = {
      matchId: "e", matchTitle: "Chiefs @ Broncos", league: "NFL", betType: "spread", selection: "Denver Broncos -3", odds: -108,
      modelEvPercentage: 3.1, tracking: { side: "home", line: -3, oddsEventId: "e", homeTeam: HOME, awayTeam: AWAY, startTime: "2027-01-10T21:00:00Z" },
    };
    expect(BetSlipItemSchema.safeParse(item).success).toBe(true);
    expect(BetSlipItemSchema.safeParse({ ...item, odds: 1.93 }).success).toBe(false);
  });
});
