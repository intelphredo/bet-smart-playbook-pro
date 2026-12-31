import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { lockedPickSide } from "@/hooks/useLockedPredictions";

const teams = { home_team: "Utah Mammoth", away_team: "Colorado Avalanche" };

describe("lockedPickSide", () => {
  it("turns the saved team name into a side", () => {
    expect(lockedPickSide({ prediction: "Utah Mammoth Win", ...teams })).toBe("home");
    expect(lockedPickSide({ prediction: "Colorado Avalanche Win", ...teams })).toBe("away");
  });
  it("still reads older rows and refuses to guess", () => {
    expect(lockedPickSide({ prediction: "away", ...teams })).toBe("away");
    expect(lockedPickSide({ prediction: "Boston Bruins Win", ...teams })).toBeNull();
  });
});
