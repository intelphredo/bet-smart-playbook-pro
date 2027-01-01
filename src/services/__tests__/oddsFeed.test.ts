import { afterEach, expect, it, vi } from "vitest";
import { fetchOddsEvents } from "@/services/oddsFeed";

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
