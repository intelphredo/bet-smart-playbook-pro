export interface BankrollSettings {
  currentBankroll: number;
  startingBankroll: number;
  /** True once the user has entered their own number */
  confirmed: boolean;
}

export const DEFAULT_BANKROLL_SETTINGS: BankrollSettings = { currentBankroll: 1000, startingBankroll: 1000, confirmed: false };
