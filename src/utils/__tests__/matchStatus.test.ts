import { describe, it, expect } from "vitest";
import { isMatchLive, isMatchFinished, finishedLabel } from "@/utils/matchStatus";

describe("match status", () => {
  it.each(["finished", "final", "Final/OT", "post", "End of Game", "Full Time"])("%s is over, not live", (s) => {
    expect(isMatchLive(s)).toBe(false);
    expect(isMatchFinished(s)).toBe(true);
  });
  it.each(["live", "in", "in_progress", "In Progress", "Halftime", "1st Half 12:45", "Q1 5:30", "P2 10:00", "OT 3:20", "OT2", "End of 1st Half", "STATUS_IN_PROGRESS"])("%s is live", (s) => {
    expect(isMatchLive(s)).toBe(true);
    expect(isMatchFinished(s)).toBe(false);
  });
  it.each(["scheduled", "pre", "not started", "postponed", "", undefined])("%s is neither", (s) => {
    expect(isMatchLive(s)).toBe(false);
    expect(isMatchFinished(s)).toBe(false);
  });
  it("labels finished games without a leftover clock", () => {
    expect(finishedLabel("Q4 12:00")).toBe("Final");
    expect(finishedLabel("P3 0:00")).toBe("Final");
    expect(finishedLabel(undefined)).toBe("Final");
    expect(finishedLabel("Final/OT")).toBe("Final/OT");
    expect(finishedLabel("Postponed")).toBe("Postponed");
  });
});
