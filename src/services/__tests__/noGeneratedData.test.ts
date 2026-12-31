import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchESPNEvents } from "@/services/espnApi";
import { mapESPNEventToMatch } from "@/services/espnMappers";
import { mapOddsApiToMatch } from "@/services/oddsApiMappers";
import { fetchBettingTrends, fetchMatchBettingTrend, fetchTeamBettingHistory } from "@/services/bettingTrendsService";
import { runComprehensiveAnalysis } from "@/utils/predictions/factors/comprehensiveFactors";
import { generateStatisticalEdgePrediction } from "@/utils/predictions/algorithms/statisticalEdge";
import { generateValuePickPrediction } from "@/utils/predictions/algorithms/valuePickFinder";

const team = (id: string, name: string, homeAway: string, rec: string) => ({
  id, homeAway, team: { id, name, abbreviation: name.slice(0, 3).toUpperCase(), displayName: name, logo: "" },
  records: [{ type: "total", summary: rec }],
});
const event: any = {
  id: "401", date: "2099-01-10T21:00Z", name: "", shortName: "",
  status: { type: { state: "pre", description: "Scheduled" }, period: 0, displayClock: "" },
  competitions: [{ id: "401", competitors: [team("7", "Broncos", "home", "10-3"), team("12", "Chiefs", "away", "8-5")] }],
};

afterEach(() => vi.unstubAllGlobals());

describe("no generated data", () => {
  it("leaves odds empty on ESPN games and maps them the same way every time", () => {
    const match = mapESPNEventToMatch(event, "NFL")!;
    expect(match.odds).toEqual({ homeWin: 0, awayWin: 0 });
    expect(match.liveOdds).toEqual([]);
    expect(match.homeTeam.recentForm).toEqual([]);
    expect(mapESPNEventToMatch(event, "NFL")).toEqual(match);
  });
  it("skips unreadable games", () => {
    expect(mapESPNEventToMatch({ ...event, competitions: [{}] } as any, "NFL")).toBeNull();
  });
  it("returns no games when ESPN is down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    expect(await fetchESPNEvents("NFL")).toEqual([]);
  });
  it("reports no public or sharp money data", async () => {
    expect(await fetchBettingTrends("NFL")).toEqual([]);
    expect(await fetchMatchBettingTrend("1", "a", "b", "NFL")).toBeNull();
    expect(await fetchTeamBettingHistory("a", "NFL")).toBeNull();
  });
  it("predicts the same thing twice, with no EV when there are no odds", () => {
    const match = mapESPNEventToMatch(event, "NFL")!;
    for (const predict of [generateStatisticalEdgePrediction, generateValuePickPrediction]) {
      const first = predict(match).prediction;
      expect(first.evPercentage).toBeUndefined();
      expect(Number.isFinite(first.confidence)).toBe(true);
      expect(predict(match).prediction).toEqual(first);
    }
  });
  it("reads American prices from the feed as decimals", () => {
    const [m] = mapOddsApiToMatch([{
      id: "x", commence_time: "2099-01-10T21:00:00Z", home_team: "Denver Broncos", away_team: "Kansas City Chiefs",
      bookmakers: [{ key: "fanduel", title: "FanDuel", last_update: "2099-01-10T20:00:00Z", markets: [{ key: "h2h", outcomes: [
        { name: "Denver Broncos", price: -150 }, { name: "Kansas City Chiefs", price: 130 }] }] }],
    }], [], "NFL");
    expect(m.odds.homeWin).toBeCloseTo(1.6667, 4);
    expect(m.odds.awayWin).toBeCloseTo(2.3, 4);
  });
});

describe("prediction factors", () => {
  it("uses only home field and record when nothing else is known", () => {
    const { factors, reasoning } = runComprehensiveAnalysis(mapESPNEventToMatch(event, "NFL")!);
    const moved = factors.filter(f => f.impact !== 0).map(f => f.name);
    expect(moved).toEqual(["Home Court", "Season Record"]);
    expect(reasoning.join(" ")).not.toMatch(/coach|matchup historically|back-to-back|rest|streak|HOT/i);
  });
  it("names both records when one team is clearly better", () => {
    const m = mapESPNEventToMatch(event, "NFL")!;
    m.awayTeam.record = "2-11";
    const record = runComprehensiveAnalysis(m).factors.find(f => f.name === "Season Record")!;
    expect(record).toMatchObject({ favoredTeam: "home", impact: 4 });
    expect(record.description).toContain("10-3");
  });
  it("uses real recent results when present", () => {
    const m = mapESPNEventToMatch(event, "NFL")!;
    m.homeTeam.recentForm = ["W", "W", "W", "W", "W"];
    m.awayTeam.recentForm = ["L", "L", "L", "L", "L"];
    expect(runComprehensiveAnalysis(m).factors.find(f => f.name === "Momentum")!.impact).toBeGreaterThan(0);
  });
});
