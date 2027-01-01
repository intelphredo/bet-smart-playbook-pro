import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Match, League } from "@/types/sports";
import { clearSavedDays, fetchGames, hasActiveGame } from "@/services/espnApi";
import { useMemo, useState, useEffect } from "react";
import { throttle } from "@/utils/cache/updateBatcher";

interface UseESPNDataOptions {
  league?: League | "ALL";
  refreshInterval?: number;
}

const LIVE_REFRESH_MS = 10_000;
const SCHEDULE_REFRESH_MS = 5 * 60_000;
// Yesterday too: late games run past midnight
const SCORE_DAYS = [-1, 0];
const OTHER_DAYS = [-2, 1, 2, 3, 4, 5, 6];
const NO_GAMES: Match[] = [];

const startMs = (m: Match) => Date.parse(m.startTime);

export function useESPNData({ league = "ALL", refreshInterval = 60_000 }: UseESPNDataOptions = {}) {
  const intervalFor = (matches?: Match[]) => (matches && hasActiveGame(matches) ? LIVE_REFRESH_MS : refreshInterval);

  // Today's scores load on their own, so they never wait for the rest of the week
  const scores = useQuery({
    queryKey: ["espn-scores", league],
    queryFn: () => fetchGames(league, SCORE_DAYS),
    refetchInterval: query => intervalFor(query.state.data),
    staleTime: 0,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    placeholderData: keepPreviousData,
  });
  const schedule = useQuery({
    queryKey: ["espn-schedule", league],
    queryFn: () => fetchGames(league, OTHER_DAYS),
    refetchInterval: SCHEDULE_REFRESH_MS,
    staleTime: SCHEDULE_REFRESH_MS,
    placeholderData: keepPreviousData,
  });

  const allMatches = useMemo(() => {
    // Saved pages can hold something else entirely, so check before using them
    const week = Array.isArray(schedule.data) ? schedule.data : NO_GAMES;
    const today = Array.isArray(scores.data) ? scores.data : NO_GAMES;
    // The newest scores win when a game is in both
    return [...new Map([...week, ...today].map(m => [m.id, m])).values()];
  }, [schedule.data, scores.data]);

  const { upcomingMatches, liveMatches, finishedMatches } = useMemo(() => ({
    upcomingMatches: allMatches
      .filter(m => m.status === "scheduled" || m.status === "pre")
      .sort((a, b) => startMs(a) - startMs(b)),
    liveMatches: allMatches.filter(m => m.status === "live").sort((a, b) => startMs(a) - startMs(b)),
    finishedMatches: allMatches.filter(m => m.status === "finished").sort((a, b) => startMs(b) - startMs(a)),
  }), [allMatches]);

  const activeInterval = intervalFor(allMatches);
  const updatedAt = scores.dataUpdatedAt;
  const [secondsUntilRefresh, setSecondsUntilRefresh] = useState(0);
  useEffect(() => {
    const updateCountdown = () =>
      setSecondsUntilRefresh(Math.max(0, Math.ceil((activeInterval - (Date.now() - updatedAt)) / 1000)));
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [updatedAt, activeInterval]);

  const refetchScores = scores.refetch;
  const refetchSchedule = schedule.refetch;
  const refetch = useMemo(
    () => throttle(() => {
      clearSavedDays();
      refetchScores();
      refetchSchedule();
    }, 5000),
    [refetchScores, refetchSchedule]
  );

  const lastRefresh = useMemo(() => new Date(updatedAt || Date.now()), [updatedAt]);

  return {
    upcomingMatches,
    liveMatches,
    finishedMatches,
    allMatches,
    isLoading: scores.isLoading,
    isFetching: scores.isFetching,
    error: scores.error,
    refetch,
    hasLiveGames: liveMatches.length > 0,
    lastRefresh,
    secondsUntilRefresh,
    activeInterval,
  };
}
