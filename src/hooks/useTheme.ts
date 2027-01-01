import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

/** index.html reads the same key before the page draws, so the right colors show from the start. */
const THEME_KEY = "edgeiq-theme";
const listeners = new Set<() => void>();

const current = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

export function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // private browsing can block storage; the choice then lasts for this visit
  }
  listeners.forEach(notify => notify());
}

/** Dark unless the person picked light. */
export const useTheme = (): Theme => useSyncExternalStore(subscribe, current, () => "dark");
