import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fetchAllPredictions } from "@/utils/fetchAllPredictions";
import { useBacktestSimulator } from "@/hooks/useBacktestSimulator";

vi.mock("@/utils/fetchAllPredictions", () => ({ fetchAllPredictions: vi.fn() }));

const pick = (match: string, day: number, algorithm_id: string, status: string) => ({
  match_id: match, algorithm_id, status, prediction: `${algorithm_id} Win`, confidence: 60, league: "NFL",
  home_team: "a", away_team: "b", match_title: match,
  predicted_at: `2026-11-0${day}T18:00:00Z`, result_updated_at: `2026-11-0${day}T23:00:00Z`,
});

describe("best performer backtest", () => {
  it("never uses results that weren't known yet", async () => {
    // A wins on day 1, B wins on days 2 and 3. With hindsight B looks best from the start.
    vi.mocked(fetchAllPredictions).mockResolvedValue([
      pick("m1", 1, "A", "won"), pick("m1", 1, "B", "lost"),
      pick("m2", 2, "A", "lost"), pick("m2", 2, "B", "won"),
      pick("m3", 3, "A", "lost"), pick("m3", 3, "B", "won"),
    ]);
    const client = new QueryClient();
    const { result } = renderHook(
      () => useBacktestSimulator({ strategy: "best_performer", startingBankroll: 1000, stakeType: "flat", stakeAmount: 10, minConfidence: 50, days: 90 }),
      { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // Day 1: nothing known, no bet. Day 2: only A has a win, so it backs A and loses.
    expect(result.current.data!.betHistory[0]).toMatchObject({ matchTitle: "m2", prediction: "A Win", result: "lost" });
  });
});
