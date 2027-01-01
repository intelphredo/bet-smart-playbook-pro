import { it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Match } from "@/types/sports";
import { TopValuePanel } from "../TopValuePanel";

// Opening odds come from the database; not needed here
vi.mock("@/components/OpeningOddsLine", () => ({ OpeningOddsLine: () => null, toOpeningGame: () => ({}) }));

it("shows whole-number scores", () => {
  const match = {
    id: "1", league: "NHL", startTime: "2027-01-01T19:00:00Z", status: "scheduled",
    homeTeam: { name: "Senators" }, awayTeam: { name: "Penguins" },
    smartScore: { overall: 63, components: { value: 83, momentum: 55.00000000000001, oddsMovement: 50 } },
  } as unknown as Match;
  render(<MemoryRouter><TopValuePanel matches={[match]} /></MemoryRouter>);
  expect(screen.getByText("55")).toBeTruthy();
  expect(screen.queryByText(/55\.0/)).toBeNull();
});
