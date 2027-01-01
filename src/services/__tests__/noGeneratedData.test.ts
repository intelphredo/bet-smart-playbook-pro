import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchGames } from "@/services/espnApi";
import { mapESPNEventToMatch } from "@/services/espnMappers";
import { mapOddsApiToMatch } from "@/services/oddsApiMappers";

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
  it("says so when ESPN is down, instead of inventing games", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    await expect(fetchGames("NFL", [0])).rejects.toThrow("down");
  });
  it("attaches no prediction to a game", () => {
    expect(mapESPNEventToMatch(event, "NFL")).not.toHaveProperty("prediction");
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
