import { useCallback, useSyncExternalStore } from "react";
import { BankrollSettings, DEFAULT_BANKROLL_SETTINGS } from "@/types/bankroll";

const STORAGE_KEY = "bankroll_settings";
const listeners = new Set<() => void>();
let memory = "";

function read(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? memory;
  } catch {
    return memory; // private browsing can block storage
  }
}

function write(settings: BankrollSettings) {
  memory = JSON.stringify(settings);
  try {
    localStorage.setItem(STORAGE_KEY, memory);
  } catch {
    // kept in memory for this visit
  }
  listeners.forEach(notify => notify());
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

function parse(raw: string): BankrollSettings {
  try {
    const saved = JSON.parse(raw || "{}");
    const number = (value: unknown, fallback: number) => (Number(value) >= 0 && value !== null && value !== undefined ? Number(value) : fallback);
    return {
      currentBankroll: number(saved.currentBankroll, DEFAULT_BANKROLL_SETTINGS.currentBankroll),
      startingBankroll: number(saved.startingBankroll, DEFAULT_BANKROLL_SETTINGS.startingBankroll),
      // Earlier versions saved the default by themselves, so only a changed number counts as the user's own
      confirmed: saved.confirmed === true || (saved.currentBankroll > 0 && saved.currentBankroll !== DEFAULT_BANKROLL_SETTINGS.currentBankroll),
    };
  } catch {
    return DEFAULT_BANKROLL_SETTINGS;
  }
}

/** The money set aside for betting. Saved on this device and shared by every screen. */
export function useBankrollSettings() {
  const settings = parse(useSyncExternalStore(subscribe, read, () => ""));
  const update = useCallback((change: Partial<BankrollSettings>) => write({ ...parse(read()), ...change, confirmed: true }), []);
  return {
    settings,
    update,
    /** Null until the user enters their own number, so nothing is sized from a made-up one */
    bankroll: settings.confirmed && settings.currentBankroll > 0 ? settings.currentBankroll : null,
  };
}
