import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useAuth } from "@/hooks/useAuth";
import { usePreferences } from "@/hooks/usePreferences";
import { toBookIds } from "@/utils/betting/sportsbooks";

const KEY = "edgeiq-my-sportsbooks";
const listeners = new Set<() => void>();
let memory = "";

function read(): string {
  try {
    return localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory; // private browsing can block storage
  }
}

function write(ids: string[]) {
  memory = JSON.stringify(ids);
  try {
    localStorage.setItem(KEY, memory);
  } catch {
    // kept in memory for this visit
  }
  listeners.forEach(notify => notify());
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

function parse(raw: string): string[] {
  try {
    return toBookIds(JSON.parse(raw || "[]"));
  } catch {
    return [];
  }
}

/**
 * The sportsbooks the user can bet at. Saved to the account when signed in, otherwise
 * on this device. An empty list means every book.
 */
export function useMySportsbooks() {
  const { user } = useAuth();
  const { preferences, updatePreference } = usePreferences();
  const local = useSyncExternalStore(subscribe, read, () => "");

  const books = useMemo(
    () => (user ? toBookIds(preferences.favorites?.sportsbooks) : parse(local)),
    [user, preferences.favorites?.sportsbooks, local]
  );

  const setBooks = useCallback(
    (ids: string[]) => {
      const clean = toBookIds(ids);
      if (user) void updatePreference("favorites", "sportsbooks", clean);
      else write(clean);
    },
    [user, updatePreference]
  );

  return { books, setBooks };
}
