import { useMemo } from "react";
import { League } from "@/types/sports";
import { useOddsApi } from "@/hooks/useOddsApi";
import { countSharpGames, findSharpEdges } from "@/utils/betting/sharpLine";

export function useSharpEdges(league: League | "ALL", minEvPercent = 2) {
  const { matches, isLoading, isError, isFetching, refetch } = useOddsApi(league);
  const edges = useMemo(() => findSharpEdges(matches, { minEvPercent }), [matches, minEvPercent]);
  return {
    edges,
    gamesChecked: matches.length,
    gamesWithSharpLine: useMemo(() => countSharpGames(matches), [matches]),
    isLoading,
    isError,
    isFetching,
    refetch,
  };
}
