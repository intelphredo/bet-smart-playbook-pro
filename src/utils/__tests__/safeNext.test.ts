import { expect, it } from "vitest";
import { safeNext } from "../safeNext";

it("returns to pages of this app only", () => {
  expect(safeNext("/bet-history?sync=1")).toBe("/bet-history?sync=1");
  for (const bad of [null, "", "https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)"]) expect(safeNext(bad)).toBe("/");
});
