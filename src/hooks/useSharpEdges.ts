import { useEffect, useMemo, useState } from "react";
import { League } from "@/types/sports";
import { useMySportsbooks } from "@/hooks/useMySportsbooks";
import { useOddsApi } from "@/hooks/useOddsApi";
import { countSharpGames, findSharpEdges, hasFreshSharpPrice } from "@/utils/betting/sharpLine";

const RECHECK_MS = 30_000;

export function useSharpEdges(league: League | "ALL", minEvPercent = 2) {
  const { matches, isLoading, isError, isFetching, refetch } = useOddsApi(league);

  const { books } = useMySportsbooks();

  // Prices age while the page is open, so check again even when no new ones arrive
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick(t => t + 1), RECHECK_MS);
    return () => clearInterval(timer);
  }, []);

  const { edges, gamesWithSharpLine, isStale } = useMemo(() => {
    const now = Date.now();
    const gamesWithSharpLine = countSharpGames(matches);
    return {
      edges: findSharpEdges(matches, { minEvPercent, books, now }),
      gamesWithSharpLine,
      isStale: gamesWithSharpLine > 0 && !hasFreshSharpPrice(matches, now),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matches, minEvPercent, books, tick]);

  return { edges, matches, gamesChecked: matches.length, gamesWithSharpLine, isStale, isLoading, isError, isFetching, refetch };
}
