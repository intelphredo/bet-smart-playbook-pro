import { expect, it } from "vitest";
import { Team } from "@/types/sports";
import { teamTitle } from "../teamName";

it("names colleges by school and pro teams by nickname", () => {
  const cougars = { name: "Cougars", fullName: "BYU Cougars" } as Team;
  expect(teamTitle(cougars, "NCAAF")).toBe("BYU Cougars");
  expect(teamTitle({ name: "Cougars" } as Team, "NCAAF")).toBe("Cougars");
  expect(teamTitle({ name: "Predators", fullName: "Nashville Predators" } as Team, "NHL")).toBe("Predators");
});
