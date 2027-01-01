import { describe, it, expect } from "vitest";
import { Match } from "@/types/sports";
import { scoreStripGames } from "@/utils/scoreStrip";

const games = (league: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `${league}-${i}`, league }) as Match);

describe("scoreStripGames", () => {
  it("leaves soccer out and fills its places with other games", () => {
    const strip = scoreStripGames(games("EPL", 1), [...games("MLS", 3), ...games("NHL", 12)], [...games("SOCCER", 5), ...games("NBA", 12)]);
    expect(strip).toHaveLength(20);
    expect(new Set(strip.map((g) => g.league))).toEqual(new Set(["NHL", "NBA"]));
  });
  it("puts live games first and never shows more than 20", () => {
    const strip = scoreStripGames(games("NFL", 4), games("NHL", 12), games("NBA", 12));
    expect(strip).toHaveLength(20);
    expect(strip[0].id).toBe("NFL-0");
  });
});
