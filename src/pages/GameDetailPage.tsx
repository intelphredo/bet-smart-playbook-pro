import React, { useMemo, useCallback, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useSportsData } from "@/hooks/useSportsData";
import { Match, League } from "@/types/sports";
import NavBar from "@/components/NavBar";
import AppBreadcrumb from "@/components/layout/AppBreadcrumb";
import HeadToHeadHistory from "@/components/match/HeadToHeadHistory";
import TeamNewsInjuries from "@/components/match/TeamNewsInjuries";
import { GamePrices } from "@/components/Odds/GamePrices";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { motion } from "framer-motion";

// New section components
import {
  GameHeader,
  TeamSnapshots,
  WinChanceCard,
} from "@/components/GameDetail";

const SECTION_LABELS = ["Header", "Teams", "Win chance", "Prices", "H2H"];

const GameDetailPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  // Swipe navigation
  const sectionRefs = useRef<(HTMLDivElement | null)[]>([]);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const [activeSection, setActiveSection] = useState(0);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, []);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (!touchStart.current) return;
    const dx = e.changedTouches[0].clientX - touchStart.current.x;
    const dy = e.changedTouches[0].clientY - touchStart.current.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      const next = dx < 0
        ? Math.min(activeSection + 1, SECTION_LABELS.length - 1)
        : Math.max(activeSection - 1, 0);
      if (next !== activeSection) {
        setActiveSection(next);
        sectionRefs.current[next]?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
    touchStart.current = null;
  }, [activeSection]);

  const { upcomingMatches, liveMatches, finishedMatches, isLoading } = useSportsData({
    refreshInterval: 30000,
    useExternalApis: true,
  });

  const match = useMemo(
    () => [...upcomingMatches, ...liveMatches, ...finishedMatches].find((m) => m.id === id),
    [upcomingMatches, liveMatches, finishedMatches, id]
  );

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <NavBar />
        <div className="container max-w-4xl mx-auto py-6 px-4">
          <div className="animate-pulse space-y-4">
            <div className="h-8 bg-muted rounded w-1/3" />
            <div className="h-48 bg-muted rounded" />
            <div className="h-32 bg-muted rounded" />
          </div>
        </div>
      </div>
    );
  }

  // Not found
  if (!match) {
    return (
      <div className="min-h-screen bg-background">
        <NavBar />
        <div className="container max-w-4xl mx-auto py-6 px-4">
          <AppBreadcrumb />
          <Card className="mt-6">
            <CardContent className="py-12 text-center">
              <AlertTriangle className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
              <h2 className="text-xl font-semibold mb-2">Game Not Found</h2>
              <p className="text-muted-foreground mb-4">
                The game you're looking for doesn't exist or has been removed.
              </p>
              <Button onClick={() => navigate("/")} className="min-h-[44px] min-w-[120px]">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back to Dashboard
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const league = match.league as League;

  let sectionIndex = 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-accent/5">
      <NavBar />
      <div
        className="container max-w-4xl mx-auto py-6 px-4 space-y-6"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <AppBreadcrumb />

        {/* Swipe dots indicator — mobile only */}
        <div className="flex items-center justify-center gap-1.5 py-1 md:hidden">
          {SECTION_LABELS.map((label, i) => (
            <button
              key={label}
              onClick={() => {
                setActiveSection(i);
                sectionRefs.current[i]?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className={`h-1.5 rounded-full transition-all ${
                i === activeSection ? "w-5 bg-primary" : "w-1.5 bg-muted-foreground/30"
              }`}
              aria-label={`Jump to ${label}`}
            />
          ))}
        </div>

        {/* SECTION 1: Game Header */}
        <div ref={(el) => { sectionRefs.current[sectionIndex++] = el; }}>
          <GameHeader match={match} league={league} />
        </div>

        {/* SECTION 2: Team Snapshots */}
        <div ref={(el) => { sectionRefs.current[sectionIndex++] = el; }}>
          <TeamSnapshots match={match} league={league} />
        </div>

        {/* SECTION 3: The market's view and EdgeIQ's pick */}
        <div ref={(el) => { sectionRefs.current[sectionIndex++] = el; }}>
          <WinChanceCard match={match} />
        </div>

        {/* Every book's price */}
        <div ref={(el) => { sectionRefs.current[sectionIndex++] = el; }}>
          <GamePrices match={match} />
        </div>

        {/* SECTION 5: Head-to-Head History */}
        <div ref={(el) => { sectionRefs.current[sectionIndex++] = el; }}>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
          >
            <HeadToHeadHistory
              homeTeamId={match.homeTeam?.id || "home"}
              homeTeamName={match.homeTeam?.name || "Home Team"}
              homeTeamShortName={match.homeTeam?.shortName}
              homeTeamLogo={match.homeTeam?.logo}
              awayTeamId={match.awayTeam?.id || "away"}
              awayTeamName={match.awayTeam?.name || "Away Team"}
              awayTeamShortName={match.awayTeam?.shortName}
              awayTeamLogo={match.awayTeam?.logo}
              league={league}
            />
          </motion.div>
        </div>

        {/* Team News & Injuries */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
        >
          <TeamNewsInjuries
            homeTeamName={match.homeTeam?.name || "Home Team"}
            awayTeamName={match.awayTeam?.name || "Away Team"}
            league={league}
          />
        </motion.div>
      </div>
    </div>
  );
};

export default GameDetailPage;
