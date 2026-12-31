import { Match } from "@/types/sports";

interface OddsMovementFactor {
  key: string;
  impact: "positive" | "negative" | "neutral";
  weight: number;
  description: string;
}

/**
 * A match carries one current quote per sportsbook. Differences between those quotes are
 * price differences between books, not movement over time, so this stays neutral until
 * recorded history (the odds_history table) is passed in.
 */
export function calculateOddsMovementImpact(_match: Match): {
  adjustedValueScore: number;
  oddsFactors: OddsMovementFactor[];
} {
  return { adjustedValueScore: 50, oddsFactors: [] };
}
