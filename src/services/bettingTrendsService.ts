// Betting Trends Service
//
// Public ticket %, money % and team ATS records need a paid data provider, and none
// is connected. These functions report "no data" until one is. They must never
// return generated numbers: people stake real money on what these screens show.

import { BettingTrend, TeamBettingHistory } from '@/types/bettingTrends';
import { League } from '@/types/sports';

export async function fetchBettingTrends(_league: League): Promise<BettingTrend[]> {
  return [];
}

export async function fetchMatchBettingTrend(
  _matchId: string,
  _homeTeam: string,
  _awayTeam: string,
  _league: League
): Promise<BettingTrend | null> {
  return null;
}

export async function fetchTeamBettingHistory(
  _teamName: string,
  _league: League
): Promise<TeamBettingHistory | null> {
  return null;
}
