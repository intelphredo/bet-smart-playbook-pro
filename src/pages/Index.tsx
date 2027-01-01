// Command Center Home Page - dashboard showing everything at a glance
import { useState, useMemo, useCallback, useDeferredValue, startTransition, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { League, Match } from "@/types/sports";
import NavBar from "@/components/NavBar";
import PageFooter from "@/components/PageFooter";
import { useSportsData } from "@/hooks/useSportsData";
import { useSharpEdges } from "@/hooks/useSharpEdges";
import { scoreStripGames } from "@/utils/scoreStrip";
import { SyncButton } from "@/components/Portfolio/SyncButton";
import { PicksPanel } from "@/components/Picks/PicksPanel";
import { toast } from "sonner";
import { usePreferences } from "@/hooks/usePreferences";

// Layout
import { ScoreboardStrip } from "@/components/layout/ScoreboardStrip";
import TopLoader from "@/components/ui/TopLoader";
import { LiveScoresProvider } from "@/providers/LiveScoresProvider";

// Command Center Panels
import {
  CommandCenterTopBar,
  SharpEdgePanel,
  RecentGamesStrip,
} from "@/components/CommandCenter";

// Existing components still used
import { PredictionDisclaimer } from "@/components/legal";
import { GroupedLeagueSelect, LEAGUE_CATEGORIES } from "@/components/filters/GroupedLeagueSelect";
import { LazyRender } from "@/components/ui/lazy-render";

const ALL_LEAGUES = Object.values(LEAGUE_CATEGORIES).flatMap(cat => cat.leagues);

const Index = () => {
  const navigate = useNavigate();
  const [selectedLeague, setSelectedLeague] = useState<string>("ALL");
  const { preferences } = usePreferences();

  const handleLeagueChange = useCallback((league: string) => {
    startTransition(() => {
      setSelectedLeague(league);
    });
  }, []);

  const {
    upcomingMatches,
    liveMatches,
    finishedMatches,
    isLoading,
    isFetching,
    refetchWithTimestamp,
    hasLiveGames,
    lastRefresh: dataLastRefresh,
    secondsUntilRefresh,
    activeInterval,
  } = useSportsData({
    league: selectedLeague as any,
    refreshInterval: 30000, // 30 second auto-refresh
    useExternalApis: true,
  });

  // Filter by league
  const filterByLeague = useCallback((matches: Match[]) => {
    if (selectedLeague === "ALL") return matches;
    return matches.filter(m => m.league?.toUpperCase() === selectedLeague);
  }, [selectedLeague]);

  const filteredUpcoming = useMemo(() => filterByLeague(upcomingMatches), [upcomingMatches, filterByLeague]);
  const filteredLive = useMemo(() => filterByLeague(liveMatches), [liveMatches, filterByLeague]);
  const filteredFinished = useMemo(() => filterByLeague(finishedMatches), [finishedMatches, filterByLeague]);

  // Same feed as the Sharp Edges panel, so this costs no extra request
  const { edges: sharpEdges } = useSharpEdges(selectedLeague as League | "ALL");

  // All matches for live scores provider
  const allMatchesForLiveScores = useMemo(() =>
    [...filteredLive, ...filteredUpcoming, ...filteredFinished.slice(0, 20)],
    [filteredLive, filteredUpcoming, filteredFinished]
  );

  // Scores ticker
  const allScores = useMemo(() =>
    scoreStripGames(filteredLive, filteredFinished, filteredUpcoming),
    [filteredLive, filteredFinished, filteredUpcoming]
  );

  const matchesWithBets = useMemo<string[]>(() => [], []);

  const handleRefresh = useCallback(() => {
    refetchWithTimestamp();
    toast("Data refreshed", { description: "Latest sports data loaded" });
  }, [refetchWithTimestamp]);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopLoader isLoading={isLoading} />
      <NavBar />

      <LiveScoresProvider
        matches={allMatchesForLiveScores}
        matchesWithBets={matchesWithBets}
        enabled={true}
        onScoreChange={(matchId, score) => {
          console.log(`[LiveScores] Score update for ${matchId}:`, score);
        }}
      >
        {/* Scores Ticker */}
        <ScoreboardStrip matches={allScores} />

        {/* Command Center Top Bar */}
        <CommandCenterTopBar
          liveCount={filteredLive.length}
          upcomingCount={filteredUpcoming.length}
          sharpEdgeCount={sharpEdges.length}
          selectedLeague={selectedLeague}
          onLeagueChange={handleLeagueChange}
          hasLiveGames={hasLiveGames}
          secondsUntilRefresh={secondsUntilRefresh}
          isFetching={isFetching}
          lastRefresh={dataLastRefresh}
          activeInterval={activeInterval}
          onRefresh={handleRefresh}
          isLoading={isLoading}
          totalGames={(upcomingMatches?.length ?? 0) + (liveMatches?.length ?? 0)}
        />

        {/* Main Content - Command Center */}
        <main className="flex-1">
          <div className="container px-4 py-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
              <div>
                <p className="font-medium">Add your sportsbook bets</p>
                <p className="text-sm text-muted-foreground">Upload screenshots of My Bets. No sportsbook password.</p>
              </div>
              <SyncButton className="min-h-[44px] w-full sm:w-auto" />
            </div>

            {/* Prediction Disclaimer */}
            <PredictionDisclaimer className="mb-4" />

            {/* 2-Column Grid - stacks on mobile */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
              {/* LEFT: prices that beat Pinnacle */}
              <SharpEdgePanel league={selectedLeague} />

              {/* RIGHT: picks and their record */}
              <PicksPanel league={selectedLeague} />
            </div>

            {/* BOTTOM: Recent Games + Live Scores (lazy-loaded) */}
            <LazyRender height="300px" rootMargin="300px">
              <RecentGamesStrip
                liveMatches={filteredLive}
                finishedMatches={filteredFinished}
                upcomingMatches={filteredUpcoming}
              />
            </LazyRender>
          </div>
        </main>
      </LiveScoresProvider>

      <PageFooter />
    </div>
  );
};

export default Index;
