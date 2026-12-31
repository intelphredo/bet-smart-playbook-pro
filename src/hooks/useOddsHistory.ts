import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Match } from "@/types/sports";

export interface OddsHistoryPoint {
  timestamp: string;
  homeWin: number;
  awayWin: number;
  draw?: number;
  sportsbook: string;
}

export interface OddsHistory {
  matchId: string;
  history: OddsHistoryPoint[];
}

export function useOddsHistory(match: Match, enabled: boolean = false) {
  const [history, setHistory] = useState<OddsHistoryPoint[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasRealData, setHasRealData] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const hasFetchedRef = useRef(false);

  // Fetch real odds history from database
  const fetchHistory = useCallback(async () => {
    if (!match.id || !enabled) return;
    
    // Prevent duplicate fetches
    if (hasFetchedRef.current) return;
    hasFetchedRef.current = true;

    // Cancel any in-flight request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    
    abortControllerRef.current = new AbortController();
    setIsLoading(true);
    
    try {
      const { data, error } = await supabase
        .from("odds_history")
        .select("*")
        .eq("match_id", match.oddsEventId ?? match.id)
        .eq("market_type", "moneyline")
        .order("recorded_at", { ascending: true })
        .limit(100)
        .abortSignal(abortControllerRef.current.signal);

      if (error) {
        // Don't log abort errors - they're expected
        if (error.message !== 'AbortError: signal is aborted without reason') {
          console.error("Error fetching odds history:", error);
        }
        setHasRealData(false);
        return;
      }

      if (data && data.length > 0) {
        const historyPoints: OddsHistoryPoint[] = data.map((record: any) => ({
          timestamp: record.recorded_at,
          homeWin: record.home_odds || 0,
          awayWin: record.away_odds || 0,
          draw: record.draw_odds,
          sportsbook: record.sportsbook_name,
        }));

        setHistory(historyPoints);
        setHasRealData(true);
      } else {
        setHasRealData(false);
      }
    } catch (error: any) {
      // Ignore abort errors
      if (error?.name === 'AbortError') return;
      console.error("Error fetching odds history:", error);
      setHasRealData(false);
    } finally {
      setIsLoading(false);
    }
  }, [match.id, match.oddsEventId, enabled]);

  useEffect(() => {
    if (enabled) {
      fetchHistory();
    }
    
    return () => {
      // Cleanup: abort any in-flight request
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchHistory, enabled]);

  // Reset fetch status when match changes
  useEffect(() => {
    hasFetchedRef.current = false;
    setHistory([]);
    setHasRealData(false);
  }, [match.id, match.oddsEventId]);

  // Only recorded history is charted. No history yet means an empty chart.
  const getChartData = useCallback(
    (): OddsHistoryPoint[] => (hasRealData ? history : []),
    [history, hasRealData]
  );

  // Calculate movement trends
  const getMovementTrends = useMemo(() => {
    const chartData = getChartData();
    if (chartData.length < 2) return null;

    const sportsbooks = [...new Set(chartData.map(d => d.sportsbook))];
    const trends: Record<string, { home: 'up' | 'down' | 'stable'; away: 'up' | 'down' | 'stable'; homeChange: number; awayChange: number }> = {};

    sportsbooks.forEach(sportsbook => {
      const sportsbookData = chartData.filter(d => d.sportsbook === sportsbook);
      if (sportsbookData.length >= 2) {
        const first = sportsbookData[0];
        const last = sportsbookData[sportsbookData.length - 1];

        const homeChange = last.homeWin - first.homeWin;
        const awayChange = last.awayWin - first.awayWin;

        trends[sportsbook] = {
          home: Math.abs(homeChange) < 0.02 ? 'stable' : homeChange > 0 ? 'up' : 'down',
          away: Math.abs(awayChange) < 0.02 ? 'stable' : awayChange > 0 ? 'up' : 'down',
          homeChange: Math.round(homeChange * 100) / 100,
          awayChange: Math.round(awayChange * 100) / 100,
        };
      }
    });

    return trends;
  }, [getChartData]);

  const refetch = useCallback(() => {
    hasFetchedRef.current = false;
    fetchHistory();
  }, [fetchHistory]);

  return {
    history,
    chartData: getChartData(),
    hasHistory: history.length > 0 || (match.liveOdds && match.liveOdds.length > 0),
    hasRealData,
    isLoading,
    movementTrends: getMovementTrends,
    refetch,
  };
}
