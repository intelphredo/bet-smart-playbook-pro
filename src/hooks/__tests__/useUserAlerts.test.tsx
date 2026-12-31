import { expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useUserAlerts } from "@/hooks/useUserAlerts";

const names: string[] = vi.hoisted(() => []);

vi.mock("@/hooks/useAuth", () => {
  const user = { id: "u1" };
  return { useAuth: () => ({ user }) };
});
vi.mock("@/integrations/supabase/client", () => {
  const query: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit"]) query[m] = () => query;
  query.then = (done: (r: unknown) => void) => done({ data: [], error: null });
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      from: () => query,
      channel: (name: string) => { names.push(name); return channel; },
      removeChannel: () => undefined,
    },
  };
});

it("gives each listener its own channel, since the header mounts two", async () => {
  renderHook(() => [useUserAlerts(), useUserAlerts()]);
  await waitFor(() => expect(names.length).toBe(2));
  expect(new Set(names).size).toBe(2);
});
