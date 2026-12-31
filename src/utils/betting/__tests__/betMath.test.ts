import { describe, expect, it } from "vitest";
import {
  betLine, betSide, closingLineValue, espnMoneyline, fairProbabilities, FeedEvent, gradeBet, pinnaclePrice, profitOnWin, sameTeam,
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
  it("reads both ESPN price formats", () => {
    expect(espnMoneyline({ moneyline: { home: { close: { odds: "-527" } }, away: { close: { odds: "+401" } } } })).toEqual({ home: -527, away: 401 });
    expect(espnMoneyline({ homeTeamOdds: { moneyLine: -150 }, awayTeamOdds: { moneyLine: 130 } })).toEqual({ home: -150, away: 130 });
    expect(espnMoneyline({ moneyline: { home: { close: { odds: "EVEN" } }, away: { close: { odds: "-120" } } } })).toEqual({ home: 100, away: -120 });
    expect(espnMoneyline({ homeTeamOdds: {} })).toBeNull();
    expect(espnMoneyline(undefined)).toBeNull();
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
