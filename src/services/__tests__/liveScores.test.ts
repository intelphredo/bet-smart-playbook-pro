import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSavedDays, fetchGames, hasActiveGame } from "@/services/espnApi";
import { attachRealOdds } from "@/utils/betting/realOdds";
import { dedupeMatches, isSameGame } from "@/utils/teamMatching";
import { Match } from "@/types/sports";

const event = (id: string, score: string, state = "in", date = new Date(Date.now() - 3600_000).toISOString()) => ({
  id, date, status: { type: { state, description: state === "in" ? "In Progress" : "Final" }, period: 1, displayClock: "15:55" },
  competitions: [{ competitors: [["home", "Bobcats", "Quinnipiac Bobcats", score], ["away", "Peacocks", "Saint Peter's Peacocks", "4"]]
    .map(([homeAway, name, displayName, points]) => ({ homeAway, score: points, team: { id: name, name, abbreviation: name, displayName, logo: "" } })) }],
});
const replies = (events: () => unknown[]) => {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({ ok: true, json: async () => ({ events: events() }) }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

beforeEach(clearSavedDays);
afterEach(() => vi.unstubAllGlobals());

describe("live scores", () => {
  it("returns the newest score on every load while a game is on", async () => {
    let points = 8;
    const fetchMock = replies(() => [event("1", String(points))]);
    expect((await fetchGames("NCAAB", [0]))[0].score?.home).toBe(8);
    points = 11;
    expect((await fetchGames("NCAAB", [0]))[0].score?.home).toBe(11);
    expect(fetchMock.mock.calls[0][0]).toContain("groups=50");
    expect(fetchMock.mock.calls[0][1]?.cache).toBe("no-store");
  });
  it("does not download finished days again", async () => {
    const fetchMock = replies(() => [event("1", "70", "post")]);
    await fetchGames("NCAAB", [-1]);
    await fetchGames("NCAAB", [-1]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("speeds up when a game should be starting", () => {
    const at = (ms: number, status = "scheduled") => [{ status, startTime: new Date(Date.now() + ms).toISOString() }] as Match[];
    expect(hasActiveGame(at(60_000))).toBe(true);
    expect(hasActiveGame(at(3600_000))).toBe(false);
    expect(hasActiveGame(at(-60_000, "finished"))).toBe(false);
  });
});

describe("college games with the same nicknames", () => {
  const game = (id: string, home: string, away: string, espn = true): Match => ({
    id, league: "NCAAB", status: "live", startTime: "2027-01-01T19:00:00Z", odds: { homeWin: 0, awayWin: 0 },
    homeTeam: { id: "h", shortName: "", logo: "", name: espn ? home.split(" ").pop()! : home, ...(espn && { fullName: home }) },
    awayTeam: { id: "a", shortName: "", logo: "", name: espn ? away.split(" ").pop()! : away, ...(espn && { fullName: away }) },
  });
  const auburn = game("1", "Auburn Tigers", "Georgia Bulldogs");
  const clemson = game("2", "Clemson Tigers", "Gardner-Webb Bulldogs");

  it("keeps them apart", () => {
    expect(isSameGame(auburn, clemson)).toBe(false);
    expect(dedupeMatches([auburn, clemson])).toHaveLength(2);
  });
  it("gives each game its own prices", () => {
    const listed = (id: string, home: string, away: string) =>
      ({ ...game(id, home, away, false), liveOdds: [{ homeWin: 1.9, awayWin: 1.9 }] }) as Match;
    const [a, c] = attachRealOdds([auburn, clemson], [listed("x", "Clemson Tigers", "Gardner-Webb Bulldogs"), listed("y", "Auburn Tigers", "Georgia Bulldogs")]);
    expect([a.oddsEventId, c.oddsEventId]).toEqual(["y", "x"]);
  });
});
