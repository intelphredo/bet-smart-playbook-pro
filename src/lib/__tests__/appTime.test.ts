import { describe, expect, it } from "vitest";
import { addDays, format, formatTimeWithZone, getHours, isSameDay, parseISO, startOfDay } from "@/lib/appTime";

// CI runs in UTC, so these fail if anything follows the device's clock
describe("appTime", () => {
  it("shows Denver time in winter and summer", () => {
    expect(format("2027-01-01T01:16:00Z", "EEE, MMM d, h:mm a")).toBe("Thu, Dec 31, 6:16 PM");
    expect(format("2027-07-04T01:10:00Z", "EEE, MMM d, h:mm a")).toBe("Sat, Jul 3, 7:10 PM");
    expect(formatTimeWithZone("2027-01-01T01:16:00Z")).toMatch(/6:16\sPM MST/);
    expect(formatTimeWithZone("2027-07-04T01:10:00Z")).toMatch(/7:10\sPM MDT/);
  });

  it("starts the day at midnight in Denver, also when the clocks change", () => {
    expect(startOfDay("2027-01-01T01:16:00Z").toISOString()).toBe("2026-12-31T07:00:00.000Z");
    const beforeChange = startOfDay("2027-03-13T20:00:00Z");
    expect(beforeChange.toISOString()).toBe("2027-03-13T07:00:00.000Z");
    expect(addDays(beforeChange, 2).toISOString()).toBe("2027-03-15T06:00:00.000Z");
  });

  it("groups a late game under the Denver date", () => {
    expect(isSameDay("2027-01-01T01:16:00Z", "2026-12-31T18:00:00Z")).toBe(true);
    expect(getHours("2027-01-01T01:16:00Z")).toBe(18);
  });

  it("keeps a plain date on its own day", () => {
    expect(format(parseISO("2026-12-31"), "MMM d")).toBe("Dec 31");
  });

  it("still throws on a bad date, as callers expect", () => {
    expect(() => format("nope", "h:mm a")).toThrow();
  });
});
