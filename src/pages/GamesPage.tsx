import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import NavBar from "@/components/NavBar";
import AppBreadcrumb from "@/components/layout/AppBreadcrumb";
import { GroupedLeagueSelect, LEAGUE_CATEGORIES } from "@/components/filters/GroupedLeagueSelect";
import VirtualizedMatchList from "@/components/match/VirtualizedMatchList";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { UnifiedGame, useGames } from "@/hooks/useGames";

const ALL_LEAGUES = Object.values(LEAGUE_CATEGORIES).flatMap(cat => cat.leagues);

type Show = "all" | "live" | "upcoming" | "finished";
const SHOW: [Show, string, string][] = [["all", "All", "games"], ["live", "Live", "live games"], ["upcoming", "Upcoming", "upcoming games"], ["finished", "Finished", "finished games"]];

const GamesPage = () => {
  const { liveGames, upcomingGames, finishedGames, games, isLoading, isError, refetch } = useGames();
  const [league, setLeague] = useState("all");
  const [params, setParams] = useSearchParams();
  const show = SHOW.find(([id]) => id === params.get("show"))?.[0] ?? "all";

  const lists = useMemo(() => {
    const inLeague = (list: UnifiedGame[]) => (league === "all" ? list : list.filter(g => g.league?.toUpperCase() === league.toUpperCase()));
    return { all: inLeague(games), live: inLeague(liveGames), upcoming: inLeague(upcomingGames), finished: inLeague(finishedGames) };
  }, [league, games, liveGames, upcomingGames, finishedGames]);

  return (
    <div className="min-h-screen bg-background">
      <NavBar />
      <main id="main-content" className="container space-y-4 px-4 py-6">
        <AppBreadcrumb />
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">Games</h1>
          <GroupedLeagueSelect value={league} onValueChange={setLeague} leagues={ALL_LEAGUES} allLabel="All leagues" className="w-[180px]" />
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Which games">
          {SHOW.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={show === id}
              onClick={() => setParams(id === "all" ? {} : { show: id }, { replace: true })}
              className={`min-h-[44px] rounded-md px-1 text-xs font-medium sm:text-sm ${show === id ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              {label}{!isLoading && <span className="block text-[11px] font-normal tabular-nums">{lists[id].length}</span>}
            </button>
          ))}
        </div>

        {isLoading && [0, 1, 2].map(i => <Skeleton key={i} className="h-48 w-full" />)}
        {isError && (
          <div className="space-y-3 rounded-lg border p-6 text-sm">
            <p>Games didn't load.</p>
            <Button variant="outline" onClick={() => refetch()}>Try again</Button>
          </div>
        )}
        {!isLoading && !isError && (lists[show].length === 0
          ? <p className="rounded-lg border p-6 text-sm">No {league === "all" ? "" : `${league} `}{SHOW.find(([id]) => id === show)![2]} right now.</p>
          : <VirtualizedMatchList key={`${show}-${league}`} games={lists[show]} />)}
      </main>
    </div>
  );
};

export default GamesPage;
