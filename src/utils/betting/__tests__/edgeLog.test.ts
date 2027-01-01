import { describe, expect, it } from "vitest";
import { FeedEvent } from "../../../../supabase/functions/_shared/bet-math";
import { edgeRows } from "../../../../supabase/functions/_shared/edge-log";

const START = Date.parse("2027-01-10T21:00:00Z");
const NOW = START - 3 * 3_600_000;
const HOME = "Denver Broncos";
const AWAY = "Kansas City Chiefs";
const total = (key: string, line: number, over: number, under: number, at: number) => ({
  key, title: key, last_update: new Date(at - 60_000).toISOString(),
  markets: [{ key: "totals", outcomes: [{ name: "Over", price: over, point: line }, { name: "Under", price: under, point: line }] }],
});
const event = (...bookmakers: ReturnType<typeof total>[]): FeedEvent => ({ id: "e", home_team: HOME, away_team: AWAY, commence_time: new Date(START).toISOString(), bookmakers });

const first = edgeRows(event(total("pinnacle", 44.5, -105, -105, NOW), total("fanduel", 44.5, 103, -125, NOW), total("betmgm", 44.5, -110, -110, NOW)), [], "NFL", NOW);

describe("edgeRows", () => {
  it("logs every price above fair, even small ones, and nothing below it", () => {
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ id: "e:total:over:44.5:fanduel", first_edge_percent: 1.5, times_seen: 1, close_odds: 103 });
  });
  it("keeps the first price and follows Pinnacle's latest", () => {
    const later = NOW + 1_800_000;
    const [row] = edgeRows(event(total("pinnacle", 44.5, -120, 110, later), total("fanduel", 44.5, -115, -105, later)), first, "NFL", later);
    expect(row).toMatchObject({ first_odds: 103, first_edge_percent: 1.5, times_seen: 1, close_odds: -115 });
    expect(row.close_fair_probability).toBeGreaterThan(0.52);
    expect(row.close_seen_at).toBe(new Date(later).toISOString());
  });
  it("notes when Pinnacle's number moves and the book's price is gone", () => {
    const later = NOW + 1_800_000;
    const [row] = edgeRows(event(total("pinnacle", 46, -105, -105, later), total("fanduel", 46, -110, -110, later)), first, "NFL", later);
    expect(row).toMatchObject({ line: 44.5, first_sharp_line: 44.5, close_sharp_line: 46, close_odds: null });
  });
  it("counts the checks a price stays good, without logging it twice", () => {
    const later = NOW + 1_800_000;
    const rows = edgeRows(event(total("pinnacle", 44.5, -105, -105, later), total("fanduel", 44.5, 106, -130, later)), first, "NFL", later);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ times_seen: 2, best_edge_percent: 3 });
  });
  it("stops at the start of the game and without Pinnacle", () => {
    expect(edgeRows(event(total("pinnacle", 44.5, -105, -105, START)), first, "NFL", START)).toEqual([]);
    expect(edgeRows(event(total("fanduel", 44.5, 103, -125, NOW)), first, "NFL", NOW)).toEqual([]);
  });
});
