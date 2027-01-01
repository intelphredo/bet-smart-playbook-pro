import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AIPredictionsPanel } from "../AIPredictionsPanel";

const state = vi.hoisted(() => ({ stats: {} as Record<string, number> }));
vi.mock("@/hooks/useHistoricalPredictions", () => ({
  useHistoricalPredictions: () => ({ data: { stats: state.stats, predictions: [] } }),
}));
const show = () => render(<MemoryRouter><AIPredictionsPanel matches={[]} /></MemoryRouter>);

describe("AI Picks win rate", () => {
  it("says there are no results when nothing is graded", () => {
    state.stats = { total: 192, settled: 0, winRate: 0 };
    show();
    expect(screen.getByText("No results yet")).toBeTruthy();
    expect(screen.queryByText(/Win Rate/)).toBeNull();
  });
  it("shows a real win rate, including a real zero", () => {
    state.stats = { total: 10, settled: 4, winRate: 0 };
    show();
    expect(screen.getByText("0.0%")).toBeTruthy();
    expect(screen.queryByText("No results yet")).toBeNull();
  });
});
