import { describe, expect, it } from "vitest";
import { espnOpeningOdds, openingFor, SavedOpening } from "@/utils/betting/openingOdds";
import { openingRows } from "../../../../supabase/functions/_shared/bet-math";

const espn = {
  provider: { displayName: "DraftKings" },
  moneyline: { home: { open: { odds: "+290" }, close: { odds: "+287" } }, away: { open: { odds: "-364" } } },
  pointSpread: { home: { open: { line: "+9.5", odds: "-110" } }, away: { open: { line: "-9.5", odds: "-110" } } },
  total: { over: { open: { line: "o209.5", odds: "-110" } }, under: { open: { line: "u209.5", odds: "EVEN" } } },
};
const row = {
  event_id: "feed1", book_id: "draftkings", book_name: "DraftKings", league: "NBA",
  home_team: "Charlotte Hornets", away_team: "San Antonio Spurs", game_start_time: "2026-12-31T18:10:00Z",
  home_price: 287, away_price: -359, home_spread: 8.5, home_spread_price: -105, away_spread_price: -115,
  total: null, over_price: null, under_price: null, first_seen_at: "",
} as SavedOpening;
const game = { id: "401", league: "NBA", homeName: "Charlotte Hornets", awayName: "San Antonio Spurs", startTime: "2026-12-31T18:00Z" };

describe("opening odds", () => {
  it("reads the opener from ESPN, not the current price", () => {
    expect(espnOpeningOdds(espn, "NBA")).toEqual({
      book: "DraftKings", isOpener: true,
      moneyline: { home: 290, away: -364 },
      spread: { line: 9.5, home: -110, away: -110 },
      total: { line: 209.5, over: -110, under: 100 },
    });
    expect(espnOpeningOdds(espn, "EPL")).toBeUndefined();
    expect(espnOpeningOdds(undefined, "NBA")).toBeUndefined();
  });

  it("uses the saved price once ESPN drops the opener, and says it isn't the opener", () => {
    const opening = openingFor(game, [row]);
    expect(opening).toMatchObject({ isOpener: false, moneyline: { home: 287, away: -359 }, spread: { line: 8.5 } });
    expect(opening?.total).toBeUndefined();
    expect(openingFor({ ...game, openingOdds: espnOpeningOdds(espn, "NBA") }, [row])?.isOpener).toBe(true);
  });

  it("never borrows another game's price", () => {
    expect(openingFor({ ...game, startTime: "2027-01-02T18:00Z" }, [row])).toBeUndefined();
    expect(openingFor({ ...game, homeName: "Boston Celtics" }, [row])).toBeUndefined();
  });

  it("saves only games that haven't started and markets with both sides", () => {
    const event = (commence_time: string) => ({
      id: "1", league: "NBA", home_team: "A", away_team: "B", commence_time,
      bookmakers: [{ key: "fanduel", title: "FanDuel", markets: [
        { key: "h2h", outcomes: [{ name: "A", price: -120 }, { name: "B", price: 102 }] },
        { key: "totals", outcomes: [{ name: "Over", price: -110, point: 200 }] },
      ] }],
    });
    const now = Date.parse("2027-01-01T00:00:00Z");
    const rows = openingRows([event("2027-01-01T01:00:00Z"), event("2026-12-31T23:00:00Z")], now);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ home_price: -120, away_price: 102, total: null, home_spread: null });
  });
});
