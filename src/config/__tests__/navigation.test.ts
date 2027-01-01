import { describe, expect, it } from "vitest";
import { activeTab, MAIN_TABS, MORE_PAGES, SECTIONS } from "../navigation";

describe("navigation", () => {
  it("lights the right main button", () => {
    expect(activeTab("/")).toBe("Home");
    expect(activeTab("/ai-predictions")).toBe("Edges");
    expect(activeTab("/bankroll")).toBe("My Bets");
    expect(activeTab("/standings")).toBe("More");
    expect(activeTab("/game/401")).toBeNull();
  });
  it("lists each page once, with five main buttons", () => {
    const labels = MAIN_TABS.map(t => t.label);
    expect(labels).toEqual(["Home", "Edges", "Odds", "My Bets", "More"]);
    Object.keys(SECTIONS).forEach(name => expect(labels).toContain(name));
    const sections = Object.values(SECTIONS).flat().map(p => p.path);
    expect(MORE_PAGES.filter(p => sections.includes(p.path))).toEqual([]);
  });
});
