/**
 * Hook to fetch locked predictions from the database
 * These predictions are immutable and should be used instead of regenerating
 */

import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Match } from '@/types/sports';
import { isSameTeam } from '@/utils/teamMatching';

export interface LockedPrediction {
  id: string;
  match_id: string;
  algorithm_id: string;
  prediction: string;
  confidence: number;
  projected_score_home: number | null;
  projected_score_away: number | null;
  predicted_at: string;
  status: string;
  is_live_prediction: boolean;
  home_team: string | null;
  away_team: string | null;
  match_title: string | null;
  league: string | null;
  game_start_time: string | null;
}

const STATISTICAL_EDGE_ID = '85c48bbe-5b1a-4c1e-a0d5-e284e9e952f1';

// In-memory cache of locked predictions for quick lookup
const lockedPredictionsCache = new Map<string, LockedPrediction>();

/** Which side a saved pick is on. The server saves "Utah Mammoth Win"; older rows hold "home". */
export function lockedPickSide(
  pick: Pick<LockedPrediction, 'prediction' | 'home_team' | 'away_team'>
): 'home' | 'away' | 'draw' | null {
  const text = pick.prediction?.trim() ?? '';
  if (/^(home|away|draw)$/i.test(text)) return text.toLowerCase() as 'home' | 'away' | 'draw';
  const team = text.replace(/\s+win$/i, '').toLowerCase();
  if (team && team === pick.home_team?.toLowerCase()) return 'home';
  if (team && team === pick.away_team?.toLowerCase()) return 'away';
  return null;
}

const SAME_START_MS = 3 * 60 * 60 * 1000;

/** Saved picks carry the odds feed's game id, so schedule games are matched by teams and start time. */
function isForMatch(pick: LockedPrediction, match: Match): boolean {
  if (pick.match_id === match.id || pick.match_id === match.oddsEventId) return true;
  if (!pick.game_start_time || !pick.home_team || !pick.away_team || pick.league !== match.league) return false;
  return (
    Math.abs(Date.parse(pick.game_start_time) - Date.parse(match.startTime)) < SAME_START_MS &&
    isSameTeam(pick.home_team, match.homeTeam?.name) &&
    isSameTeam(pick.away_team, match.awayTeam?.name)
  );
}

/**
 * Fetch pending picks for games that are coming up or in progress
 */
export function useLockedPredictions() {
  return useQuery({
    queryKey: ['lockedPredictions'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('algorithm_predictions')
        .select('*')
        .eq('status', 'pending')
        .gt('game_start_time', new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString())
        .order('game_start_time', { ascending: true });
      
      if (error) {
        console.error('Error fetching locked predictions:', error);
        throw error;
      }
      
      // Update the in-memory cache
      const predictions = (data || []) as LockedPrediction[];
      predictions.forEach(p => {
        const key = `${p.match_id}-${p.algorithm_id}`;
        lockedPredictionsCache.set(key, p);
      });
      
      console.log(`[LockedPredictions] Cached ${predictions.length} locked predictions`);
      
      return predictions;
    },
    staleTime: 2 * 60 * 1000, // 2 minutes
    refetchInterval: 5 * 60 * 1000, // Refetch every 5 minutes
  });
}

/**
 * Apply locked prediction to a match object
 * Returns the match with the locked prediction data if available
 */
export function applyLockedPredictionToMatch(match: Match, algorithmId?: string): Match {
  const predictions = [...lockedPredictionsCache.values()].filter(p => isForMatch(p, match));
  
  // Use the asked-for algorithm, otherwise Statistical Edge, the app's default
  const lockedPrediction = algorithmId 
    ? predictions.find(p => p.algorithm_id === algorithmId)
    : predictions.find(p => p.algorithm_id === STATISTICAL_EDGE_ID) ?? predictions[0];
  const side = lockedPrediction && lockedPickSide(lockedPrediction);
  
  if (!lockedPrediction || !side) {
    return match;
  }
  
  // Apply the locked prediction to the match
  return {
    ...match,
    prediction: {
      ...match.prediction,
      recommended: side,
      confidence: lockedPrediction.confidence,
      projectedScore: {
        home: lockedPrediction.projected_score_home ?? match.prediction?.projectedScore?.home ?? 0,
        away: lockedPrediction.projected_score_away ?? match.prediction?.projectedScore?.away ?? 0,
      },
      algorithmId: lockedPrediction.algorithm_id,
      isLocked: true,
      lockedAt: lockedPrediction.predicted_at,
    },
  };
}

/**
 * Bulk check for locked predictions
 */
export async function getLockedPredictionsBulk(
  matchIds: string[]
): Promise<Map<string, LockedPrediction[]>> {
  const result = new Map<string, LockedPrediction[]>();
  
  if (matchIds.length === 0) {
    return result;
  }
  
  const { data, error } = await supabase
    .from('algorithm_predictions')
    .select('*')
    .in('match_id', matchIds);
  
  if (error) {
    console.error('Error fetching locked predictions bulk:', error);
    return result;
  }
  
  // Group by match_id
  (data || []).forEach(p => {
    const prediction = p as LockedPrediction;
    const existing = result.get(prediction.match_id) || [];
    existing.push(prediction);
    result.set(prediction.match_id, existing);
    
    // Also update cache
    lockedPredictionsCache.set(`${prediction.match_id}-${prediction.algorithm_id}`, prediction);
  });
  
  return result;
}

/**
 * Clear the locked predictions cache (should rarely be used)
 */
export function clearLockedPredictionsCache(): void {
  lockedPredictionsCache.clear();
}

/**
 * Get cache statistics
 */
export function getLockedPredictionsCacheStats(): { size: number } {
  return { size: lockedPredictionsCache.size };
}
