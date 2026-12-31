import { afterEach, expect, it, vi } from "vitest";
import { fetchOddsEvents } from "@/services/oddsFeed";
import { calculateSmartScore } from "@/utils/smartScore/core/calculator";
import type { Match } from "@/types/sports";

afterEach(() => vi.unstubAllGlobals());

it("never requests soccer odds and drops any that arrive", async () => {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    json: async () => ({ success: true, events: [{ id: "1", league: "NHL" }, { id: "2", league: "EPL" }] }),
  }));
  vi.stubGlobal("fetch", fetchMock);

  expect(await fetchOddsEvents("EPL")).toEqual([]);
  expect(await fetchOddsEvents("CHAMPIONS_LEAGUE")).toEqual([]);
  expect(fetchMock).not.toHaveBeenCalled();
  expect((await fetchOddsEvents("ALL")).map(e => e.league)).toEqual(["NHL"]);
});

it("keeps the value score within 100 when every bonus applies", () => {
  const book = (awayWin: number) => ({
    homeWin: 1.3, awayWin, updatedAt: "", sportsbook: { id: String(awayWin), name: "", logo: "", isAvailable: true },
  });
  const match = {
    id: "1", league: "NHL", status: "scheduled", startTime: "2027-01-01T00:00:00Z",
    homeTeam: { id: "h", name: "Home", shortName: "HOM", logo: "" },
    awayTeam: { id: "a", name: "Away", shortName: "AWY", logo: "" },
    odds: { homeWin: 1.3, awayWin: 3.8 }, liveOdds: [book(3.8), book(4.2)],
    prediction: { recommended: "away", confidence: 60, projectedScore: { home: 2, away: 3 } },
  } as unknown as Match;
  expect(calculateSmartScore(match).components.value).toBe(100);
});
