import { teamTitle } from "@/utils/teamName";
import { useMemo } from "react";
import { useSportsData } from "@/hooks/useSportsData";
import { LiveOdds, Match, OpeningOdds } from "@/types/sports";

export interface UnifiedGame {
  id: string;
  homeTeam: string;
  awayTeam: string;
  startTime: string;
  status: string;
  odds?: LiveOdds[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  injuries?: any;
  league?: string;
  source: string;
  lastUpdated: string;
  score?: {
    home: number;
    away: number;
    period?: string;
  };
  oddsEventId?: string;
  openingOdds?: OpeningOdds;
}

const byStart = (a: Match, b: Match) => Date.parse(a.startTime) - Date.parse(b.startTime);

/** Every game the app knows about: live first, then upcoming, then the latest results. */
export const useGames = () => {
  const {
    liveMatches, upcomingMatches, finishedMatches, isLoading, isFetching, error, refetchWithTimestamp, hasLiveGames, lastRefresh,
  } = useSportsData({ league: "ALL", refreshInterval: 30000, useExternalApis: true });

  const lastUpdated = new Date(lastRefresh ?? Date.now()).toISOString();
  const { liveGames, upcomingGames, finishedGames } = useMemo(() => {
    const toGame = (match: Match): UnifiedGame => ({
      id: match.id,
      homeTeam: teamTitle(match.homeTeam, match.league),
      awayTeam: teamTitle(match.awayTeam, match.league),
      startTime: match.startTime,
      status: match.status,
      odds: match.liveOdds,
      league: match.league,
      source: "ESPN",
      lastUpdated,
      score: match.score && { home: match.score.home, away: match.score.away, period: match.score.period },
      oddsEventId: match.oddsEventId,
      openingOdds: match.openingOdds,
    });
    return {
      liveGames: [...liveMatches].sort(byStart).map(toGame),
      upcomingGames: [...upcomingMatches].sort(byStart).map(toGame),
      finishedGames: [...finishedMatches].sort(byStart).reverse().map(toGame),
    };
  }, [liveMatches, upcomingMatches, finishedMatches, lastUpdated]);

  const games = useMemo(
    () => [...liveGames, ...upcomingGames, ...finishedGames],
    [liveGames, upcomingGames, finishedGames]
  );

  return {
    games, liveGames, upcomingGames, finishedGames,
    isLoading,
    isFetching,
    isError: Boolean(error) && games.length === 0,
    refetch: refetchWithTimestamp,
    hasLiveGames,
  };
};
