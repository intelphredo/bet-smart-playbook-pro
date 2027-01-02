export type BetType = 'moneyline' | 'spread' | 'total' | 'parlay' | 'prop';
export type BetStatus = 'pending' | 'won' | 'lost' | 'push' | 'cancelled';

/** The parts of a parlay, read from a screenshot. */
export interface ParlayDetails {
  /** False when some legs weren't visible, or when not every leg has to win (round robins) */
  complete: boolean;
  legs: SlipLeg[];
}

export interface SlipLeg {
  selection: string;
  league: string | null;
  homeTeam: string;
  awayTeam: string;
  /** ISO time of the day it is played */
  gameDate: string | null;
  isProp: boolean;
}

export interface UserBet {
  parlay_details?: ParlayDetails | null;
  id: string;
  user_id: string;
  match_id: string;
  match_title: string;
  league?: string;
  bet_type: BetType;
  selection: string;
  odds_at_placement: number;
  stake: number;
  potential_payout: number;
  status: BetStatus;
  result_profit?: number;
  placed_at: string;
  settled_at?: string;
  sportsbook?: string;
  opening_odds?: number;
  closing_odds?: number;
  clv_percentage?: number;
  closing_line?: number;
  line?: number;
  odds_event_id?: string;
  selection_side?: string;
  game_start_time?: string;
  model_confidence?: number;
  model_ev_percentage?: number;
  kelly_stake_recommended?: number;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface UserBettingStats {
  id: string;
  user_id: string;
  total_bets: number;
  pending_bets: number;
  wins: number;
  losses: number;
  pushes: number;
  total_staked: number;
  total_profit: number;
  roi_percentage: number;
  avg_odds: number;
  avg_clv: number;
  best_streak: number;
  current_streak: number;
  last_updated: string;
}

export interface BetSlipItem {
  matchId: string;
  matchTitle: string;
  league?: string;
  betType: BetType;
  selection: string;
  odds: number;
  sportsbook?: string;
  modelConfidence?: number;
  modelEvPercentage?: number;
  kellyRecommended?: number;
  tracking?: BetTracking;
}

/** What the server needs to grade a bet and save its closing price. */
export interface BetTracking {
  side: 'home' | 'away' | 'draw' | 'over' | 'under';
  line?: number;
  oddsEventId?: string;
  homeTeam: string;
  awayTeam: string;
  startTime: string;
}

// Parlay types
export interface ParlayLeg extends BetSlipItem {
  legId: string;
}

export interface Parlay {
  id: string;
  legs: ParlayLeg[];
  combinedOdds: number;
  stake: number;
  potentialPayout: number;
}

// Calculate combined parlay odds from individual American odds
export function calculateParlayOdds(legs: BetSlipItem[]): number {
  if (legs.length === 0) return 0;
  if (legs.length === 1) return Math.round(legs[0].odds);

  // Convert American odds to decimal, multiply, then convert back
  const decimalOdds = legs.map(leg => {
    const odds = Math.round(leg.odds); // Ensure whole number
    if (odds > 0) {
      return (odds / 100) + 1;
    } else {
      return (100 / Math.abs(odds)) + 1;
    }
  });

  const combinedDecimal = decimalOdds.reduce((acc, odds) => acc * odds, 1);

  // Convert back to American (always return whole number)
  if (combinedDecimal >= 2) {
    return Math.round((combinedDecimal - 1) * 100);
  } else {
    return Math.round(-100 / (combinedDecimal - 1));
  }
}

// Calculate potential payout for a parlay
export function calculateParlayPayout(combinedOdds: number, stake: number): number {
  const odds = Math.round(combinedOdds); // Ensure whole number
  if (odds > 0) {
    return stake + (stake * (odds / 100));
  } else {
    return stake + (stake * (100 / Math.abs(odds)));
  }
}

// Convert decimal odds to American odds (whole number)
export function decimalToAmerican(decimal: number): number {
  if (decimal >= 2) {
    return Math.round((decimal - 1) * 100);
  } else {
    return Math.round(-100 / (decimal - 1));
  }
}

// Convert American odds to decimal
export function americanToDecimal(american: number): number {
  if (american > 0) {
    return (american / 100) + 1;
  } else {
    return (100 / Math.abs(american)) + 1;
  }
}

// Calculate payout from American odds
export function calculatePayoutFromAmerican(odds: number, stake: number): number {
  const roundedOdds = Math.round(odds);
  if (roundedOdds > 0) {
    return stake + (stake * (roundedOdds / 100));
  } else {
    return stake + (stake * (100 / Math.abs(roundedOdds)));
  }
}

// Format American odds as string with +/- prefix
export function formatAmericanOdds(odds: number): string {
  const rounded = Math.round(odds);
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}
