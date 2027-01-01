import { describe, expect, it } from "vitest";
import { readInjuries, injuriesFor } from "@/hooks/useESPNInjuries";
import { toScore } from "@/services/espnHeadToHead";
import { Match, Team } from "@/types/sports";
import { payoutWords, spreadWords, totalWords } from "../betWords";
import { bestOfEachMarket, liveChance, pickAtBooks, totalForecast } from "../gameTake";

const NOW = Date.parse("2027-01-02T00:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const quote = (id: string, homeWin: number, awayWin: number, minutes = 1) => ({
  homeWin, awayWin, updatedAt: ago(minutes), sportsbook: { id, name: id, logo: "", isAvailable: true },
});
const game = (liveOdds: unknown[], start = NOW + 3_600_000) => ({
  id: "g", league: "NHL", startTime: new Date(start).toISOString(), liveOdds,
  homeTeam: { name: "Predators" }, awayTeam: { name: "Panthers" },
}) as unknown as Match;

describe("bestOfEachMarket", () => {
  it("shows the least costly price but recommends nothing below 2%", () => {
    const { options, bet } = bestOfEachMarket(game([quote("pinnacle", 1.95, 1.95), quote("a", 1.9, 1.9), quote("b", 1.94, 1.85)]), [], NOW);
    expect(options).toHaveLength(1);
    expect(options[0].bookId).toBe("b");
    expect(options[0].evPercent).toBeCloseTo(-3, 1);
    expect(bet).toBeNull();
  });
  it("recommends a fresh good price, never an old or unbelievable one", () => {
    const sharp = quote("pinnacle", 1.95, 1.95);
    expect(bestOfEachMarket(game([sharp, quote("a", 2.1, 1.8)]), [], NOW).bet?.evPercent).toBeCloseTo(5, 1);
    expect(bestOfEachMarket(game([sharp, quote("a", 2.1, 1.8, 20)]), [], NOW).bet).toBeNull();
    expect(bestOfEachMarket(game([sharp, quote("a", 3, 1.4)]), [], NOW).bet).toBeNull();
  });
  it("offers nothing once the game has started", () => {
    expect(bestOfEachMarket(game([quote("pinnacle", 1.95, 1.95), quote("a", 2.1, 1.8)], NOW - 1), [], NOW).options).toEqual([]);
  });
});

describe("totalForecast", () => {
  const totals = (total: number, overOdds: number, underOdds: number) => ({ ...quote("pinnacle", 1.5, 2.6), totals: { total, overOdds, underOdds } });
  it("gives the chance, and a football score from the spread", () => {
    const q = { ...totals(49.5, 1.87, 2.03), spread: { homeSpread: -17.5, awaySpread: 17.5, homeSpreadOdds: 1.9, awaySpreadOdds: 1.9 } };
    expect(totalForecast({ ...game([q]), league: "NCAAF" } as Match, NOW)).toMatchObject({ line: 49.5, over: 52, under: 48, score: { home: 34, away: 16 } });
    expect(totalForecast(game([q]), NOW)?.score).toBeNull(); // hockey
  });
  it("says nothing without a recent Pinnacle total, or after the start", () => {
    expect(totalForecast(game([quote("pinnacle", 1.9, 1.9)]), NOW)).toBeNull();
    expect(totalForecast(game([totals(6.5, 1.9, 1.9)], NOW - 1), NOW)).toBeNull();
  });
});

describe("liveChance", () => {
  it("uses a fresh price and prefers Pinnacle", () => {
    expect(liveChance(game([quote("a", 1.5, 2.6), quote("pinnacle", 2, 2, 3)]), NOW)).toMatchObject({ home: 50, book: "pinnacle" });
    expect(liveChance(game([quote("a", 1.5, 2.6)]), NOW)).toMatchObject({ home: 63, away: 37 });
  });
  it("says nothing from an old price", () => expect(liveChance(game([quote("a", 1.5, 2.6, 6)]), NOW)).toBeNull());
});

describe("bet words", () => {
  it("explains spreads", () => {
    expect(spreadWords("Panthers", -1.5, "NHL")).toBe("Panthers must win by 2 goals or more.");
    expect(spreadWords("Predators", 1.5, "NHL")).toBe("Predators must win, or lose by only 1 goal.");
    expect(spreadWords("Jets", -3, "NFL")).toBe("Jets must win by 4 points or more. Winning by exactly 3 refunds the bet.");
    expect(spreadWords("Jets", 3, "NFL")).toBe("Jets must win, or lose by 2 points or fewer. Losing by exactly 3 refunds the bet.");
    expect(spreadWords("Jets", 2, "NFL")).toBe("Jets must win, or lose by only 1 point. Losing by exactly 2 refunds the bet.");
    expect(spreadWords("Jets", 1, "NFL")).toBe("Jets must win or tie. Losing by exactly 1 refunds the bet.");
    expect(spreadWords("Jets", 0.5, "NFL")).toBe("Jets must win or tie.");
    expect(spreadWords("Jets", -0.5, "NFL")).toBe("Jets must win by 1 point or more.");
    expect(spreadWords("Jets", 0, "NFL")).toBe("Jets must win. A tie refunds the bet.");
  });
  it("explains totals and payouts", () => {
    expect(totalWords(7.5, "NHL")).toBe("Over wins with 8 goals or more from both teams together. Under wins with 7 or fewer.");
    expect(totalWords(6, "NHL")).toBe("Over wins with 7 goals or more from both teams together. Under wins with 5 or fewer. Exactly 6 refunds the bet.");
    expect(payoutWords(2)).toBe("bet $100 to win $100");
    expect(payoutWords(1 + 100 / 130)).toBe("bet $130 to win $100");
  });
});

describe("ESPN data", () => {
  it("reads both score formats", () => {
    expect(toScore({ value: 3, displayValue: "3" })).toBe(3);
    expect(toScore("0")).toBe(0);
    expect(toScore(undefined)).toBeNaN();
  });
  it("keeps current injuries for the right team, worst first", () => {
    const injury = (id: string, status: string, date: string) => ({ id, status, date, shortComment: "ir", athlete: { displayName: id } });
    const reports = readInjuries({ injuries: [
      { id: "27", displayName: "Nashville Predators", injuries: [injury("dtd", "Day-To-Day", ago(60)), injury("out", "Out", ago(60)), injury("fit", "Active", ago(60)), injury("old", "Out", "2020-11-21T00:00Z")] },
      { id: "13", displayName: "Florida Panthers", injuries: [] },
    ] }, NOW);
    expect(injuriesFor(reports, { name: "Predators" } as Team).map(i => i.id)).toEqual(["out", "dtd"]);
    expect(injuriesFor(reports, { name: "Predators" } as Team)[0].note).toBe("");
    expect(injuriesFor(reports, { name: "Panthers" } as Team)).toEqual([]);
  });
});

describe("pickAtBooks", () => {
  const pick = { bet_type: "moneyline", selection_side: "home" };
  const m = game([quote("pinnacle", 1.95, 1.95), quote("hardrockbet", 2.1, 1.8), quote("fanduel", 1.9, 1.9), quote("draftkings", 1.94, 1.86)]);
  it("finds the best price on the pick's side at the person's own books", () => {
    const offer = pickAtBooks(m, pick, ["fanduel", "draftkings"], NOW);
    expect(offer).toMatchObject({ bookId: "draftkings", side: "home" });
    expect(offer!.evPercent).toBeCloseTo(-3, 1);
  });
  it("says nothing when those books have no price", () => {
    expect(pickAtBooks(m, pick, ["betmgm"], NOW)).toBeNull();
    expect(pickAtBooks(m, { bet_type: "total", selection_side: "over" }, ["fanduel"], NOW)).toBeNull();
  });
});
