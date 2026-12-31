import { useState, memo, lazy, Suspense } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatDistanceToNow, parseISO } from "@/lib/appTime";
import { ChevronDown, ChevronUp } from "lucide-react";
import MatchParticipant from "./MatchCard/MatchParticipant";
import OddsComparisonTable from "./MatchCard/OddsComparisonTable";
import PredictedOddsRow from "./MatchCard/PredictedOddsRow";
import MatchCardFooter from "./MatchCard/MatchCardFooter";
import ScenarioBadges from "./ScenarioAnalysis/ScenarioBadges";
import MatchSourceBadge, { MatchDataSource } from "./MatchCard/MatchSourceBadge";
import FavoriteButton from "./FavoriteButton";
import { InjuryImpactBadge } from "./InjuryImpactBadge";
import { useMatchInjuryImpact } from "@/hooks/useMatchInjuryImpact";
import { useMatchWeather } from "@/hooks/useMatchWeather";
import { WeatherDisplay, IndoorBadge } from "./WeatherDisplay";
import InjuryImpactRow from "./MatchCard/InjuryImpactRow";
import { Skeleton } from "@/components/ui/skeleton";
import SharpMoneyBadge from "./MatchCard/SharpMoneyBadge";
import { FanDuelOddsBadge } from "./MatchCard/FanDuelOddsBadge";

// Lazy load heavy components that are only shown when expanded
const BettingMetrics = lazy(() => import("./BettingMetrics"));
const SocialFactorsCard = lazy(() => import("./SocialIntelligence/SocialFactorsCard").then(m => ({ default: m.SocialFactorsCard })));
const InjuryBreakdown = lazy(() => import("./MatchCard/InjuryBreakdown").then(m => ({ default: m.InjuryBreakdown })));
const LiveOdds = lazy(() => import("./LiveOdds"));
const OddsLineChart = lazy(() => import("./OddsLineChart"));

interface MatchCardProps {
  match: any;
}

const MatchCard = memo(function MatchCard({ match }: MatchCardProps) {
  const [showDetails, setShowDetails] = useState(false);
  const { injuryImpact, homeInjuries, awayInjuries, hasSignificantImpact } = useMatchInjuryImpact(match);
  const { weather, venue, isIndoor } = useMatchWeather(match);
  
  // Count injuries by status for each team
  const countSignificantInjuries = (injuries: any[]) => 
    injuries.filter(inj => ['out', 'doubtful', 'questionable'].includes(inj.status)).length;

  const formatTime = (timeString: string) => {
    try {
      const date = parseISO(timeString);
      if (match.status === "live") {
        return "LIVE";
      }
      return formatDistanceToNow(date, { addSuffix: true });
    } catch (e) {
      return timeString;
    }
  };

  const getBadgeColor = (confidence: number) => {
    if (confidence >= 70) return "bg-emerald-500 hover:bg-emerald-600";
    if (confidence >= 50) return "bg-cyan-500 hover:bg-cyan-600";
    return "bg-cyan-700 hover:bg-cyan-800";
  };

  const getSmartScoreBadgeColor = () => {
    if (!match.smartScore) return "bg-gray-500";
    if (match.smartScore.overall >= 80) return "bg-emerald-500";
    if (match.smartScore.overall >= 60) return "bg-cyan-500";
    if (match.smartScore.overall >= 40) return "bg-primary";
    return "bg-cyan-700";
  };

  // Determine data source for this match
  const getMatchSource = (): MatchDataSource => {
    const isFromEspn = match.homeTeam?.logo && match.homeTeam.logo.length > 0;
    const hasOddsData = match.liveOdds && match.liveOdds.length > 0;
    
    if (isFromEspn && hasOddsData) return "combined";
    if (hasOddsData && !isFromEspn) return "odds";
    return "espn";
  };
  
  const matchSource = getMatchSource();
  const hasOddsData = match.liveOdds && match.liveOdds.length > 0;
  const hasAdvancedMetrics = match.prediction?.evPercentage || match.prediction?.kellyStakeUnits || match.prediction?.clvPercentage;

  return (
    <Card variant="premium" className="match-card overflow-hidden relative group">
      {/* Premium gold accent line */}
      <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent" />
      
      {/* Favorite Button - Positioned Absolutely */}
      <FavoriteButton 
        type="match" 
        id={match.id} 
        className="absolute top-2 right-2 z-10" 
      />
      
      {/* Compact Header */}
      <CardHeader className="p-3 bg-gradient-to-r from-card/90 via-card/80 to-card/90 backdrop-blur-sm border-b border-border/30 flex flex-row justify-between items-center space-y-0 pr-10">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs font-medium bg-primary/10 border-primary/30 text-primary h-5 px-2">
            {match.league}
          </Badge>
          {match.status === "live" && (
            <Badge className="bg-cyan-500 text-white animate-pulse h-5 px-2 text-xs">
              ● LIVE
            </Badge>
          )}
          <MatchSourceBadge source={matchSource} hasOddsData={hasOddsData} />
        </div>
        <span className="text-xs text-muted-foreground font-medium">
          {formatTime(match.startTime)}
        </span>
      </CardHeader>

      <CardContent className="p-4">
        {/* Team matchup - more compact */}
        <div className="grid grid-cols-3 gap-3 items-center mb-4">
          <MatchParticipant 
            team={match.homeTeam} 
            injuryCount={countSignificantInjuries(homeInjuries)}
            injuryImpact={injuryImpact?.homeTeamImpact?.overallImpact || 0}
          />
          <div className="text-center">
            {match.status === "live" ? (
              <div className="space-y-0.5">
                <div className="text-xl font-bold text-destructive tracking-tight animate-pulse">
                  {match.score?.home ?? 0} - {match.score?.away ?? 0}
                </div>
                {match.score?.period && (
                  <div className="text-xs text-muted-foreground bg-accent/50 px-2 py-0.5 rounded-full inline-block">
                    {match.score.period}
                  </div>
                )}
              </div>
            ) : match.status === "finished" ? (
              <div className="space-y-0.5">
                <div className="text-xl font-bold text-foreground tracking-tight">
                  {match.score?.home ?? 0} - {match.score?.away ?? 0}
                </div>
                <div className="text-xs text-muted-foreground">Final</div>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground font-medium bg-accent/30 px-3 py-1 rounded-full">
                vs
              </div>
            )}
          </div>
          <MatchParticipant 
            team={match.awayTeam}
            injuryCount={countSignificantInjuries(awayInjuries)}
            injuryImpact={injuryImpact?.awayTeamImpact?.overallImpact || 0}
          />
        </div>
        
        {/* Injury Impact Row - show when significant injuries exist */}
        {hasSignificantImpact && injuryImpact && (
          <InjuryImpactRow
            impact={injuryImpact}
            homeInjuries={homeInjuries}
            awayInjuries={awayInjuries}
            homeTeamName={match.homeTeam.shortName}
            awayTeamName={match.awayTeam.shortName}
          />
        )}
        
        {/* Scenario Detection Badges - show max 2 */}
        
        {/* Scenario Detection Badges - show max 2 */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <ScenarioBadges match={match} maxBadges={2} />
          {/* Sharp Money Indicator */}
          <SharpMoneyBadge 
            matchId={match.id}
            homeTeam={match.homeTeam?.name || match.homeTeam?.shortName || ''}
            awayTeam={match.awayTeam?.name || match.awayTeam?.shortName || ''}
            league={match.league}
            compact
          />
          {hasSignificantImpact && (
            <InjuryImpactBadge impact={injuryImpact} compact />
          )}
          {/* Weather badge for outdoor games */}
          {weather && <WeatherDisplay weather={weather} venue={venue} league={match.league} compact />}
          {isIndoor && !['NBA', 'NHL'].includes(match.league) && <IndoorBadge venueName={venue?.venueName} />}
        </div>
        
        {/* FanDuel Odds - Primary Display */}
        {hasOddsData && (
          <div className="mb-3">
            <FanDuelOddsBadge 
              liveOdds={match.liveOdds}
              homeTeam={match.homeTeam?.shortName || match.homeTeam?.name}
              awayTeam={match.awayTeam?.shortName || match.awayTeam?.name}
              matchId={match.oddsEventId ?? match.id}
            />
          </div>
        )}
        
        {/* Core odds info */}
        <OddsComparisonTable match={match} />
        <PredictedOddsRow match={match} />
        
        {/* Footer with SmartScore */}
        <MatchCardFooter 
          match={match}
          getBadgeColor={getBadgeColor} 
          getSmartScoreBadgeColor={getSmartScoreBadgeColor} 
        />

        {/* Expandable Advanced Section */}
        {(hasAdvancedMetrics || hasOddsData) && (
          <Collapsible open={showDetails} onOpenChange={setShowDetails}>
            <CollapsibleTrigger asChild>
              <Button 
                variant="ghost" 
                size="sm" 
                className="w-full mt-3 h-8 text-xs text-muted-foreground hover:text-foreground"
              >
                {showDetails ? (
                  <>
                    <ChevronUp className="h-4 w-4 mr-1" />
                    Hide Details
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-4 w-4 mr-1" />
                    Show More Details
                  </>
                )}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-3 mt-3">
              <Suspense fallback={<Skeleton className="h-24 w-full" />}>
                {/* Injury Breakdown in expanded view */}
                {hasSignificantImpact && injuryImpact && (
                  <InjuryBreakdown
                    impact={injuryImpact}
                    homeInjuries={homeInjuries}
                    awayInjuries={awayInjuries}
                    homeTeamName={match.homeTeam.shortName}
                    awayTeamName={match.awayTeam.shortName}
                  />
                )}
                <BettingMetrics match={match} />
                <SocialFactorsCard match={match} compact />
              </Suspense>
            </CollapsibleContent>
          </Collapsible>
        )}
      </CardContent>

      {/* Odds Chart and Live Odds - lazy loaded */}
      {hasOddsData && (
        <Suspense fallback={<Skeleton className="h-32 w-full" />}>
          <OddsLineChart match={match} />
          <div className="px-4 pb-4">
            <LiveOdds odds={match.liveOdds} />
          </div>
        </Suspense>
      )}
    </Card>
  );
});

export default MatchCard;
