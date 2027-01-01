import { finishedLabel } from "@/utils/matchStatus";
import { espnOpeningOdds } from "@/utils/betting/openingOdds";
import { Match, Team, League } from "@/types/sports";
import { SPORTSBOOK_LOGOS, getTeamLogoUrl, getTeamInitials } from "@/utils/teamLogos";
import { logger } from "@/utils/logger";

interface ESPNEvent {
  id: string;
  date: string;
  name: string;
  shortName: string;
  status: {
    type: {
      state: string;
      description: string;
    };
    period: number;
    displayClock: string;
  };
  competitions: Array<{
    id: string;
    competitors: Array<{
      id: string;
      homeAway: string;
      team: {
        id: string;
        name: string;
        abbreviation: string;
        displayName: string;
        logo: string;
      };
      score?: string;
      records?: Array<{
        type: string;
        summary: string;
      }>;
    }>;
    odds?: Array<{
      provider: {
        id: string;
        name: string;
      };
      details: string;
      overUnder: number;
    }>;
  }>;
}

export interface ESPNResponse {
  events: ESPNEvent[];
}

export const mapESPNEventToMatch = (event: ESPNEvent, league: League): Match | null => {
  try {
    const competition = event.competitions[0];
    
    if (!competition || !Array.isArray(competition.competitors)) {
      throw new Error("Invalid competition data structure");
    }
    
    const homeCompetitor = competition.competitors.find(c => c.homeAway === "home");
    const awayCompetitor = competition.competitors.find(c => c.homeAway === "away");
    
    if (!homeCompetitor || !awayCompetitor) {
      throw new Error("Missing competitor data");
    }
    
    const homeRecord = homeCompetitor.records?.find(r => r.type === "total")?.summary || "";
    const awayRecord = awayCompetitor.records?.find(r => r.type === "total")?.summary || "";
    
    // The scoreboard feed has no game-by-game form, so leave it empty rather than guess
    const homeRecentForm: string[] = [];
    const awayRecentForm: string[] = [];
    
    const homeTeam: Team = {
      id: homeCompetitor.team.id,
      name: homeCompetitor.team.name,
      shortName: homeCompetitor.team.abbreviation,
      logo: homeCompetitor.team.logo,
      record: homeRecord,
      recentForm: homeRecentForm
    };
    
    const awayTeam: Team = {
      id: awayCompetitor.team.id,
      name: awayCompetitor.team.name,
      shortName: awayCompetitor.team.abbreviation,
      logo: awayCompetitor.team.logo,
      record: awayRecord,
      recentForm: awayRecentForm
    };
    
    // Enhanced status mapping with comprehensive live detection
    let status: Match["status"];
    const eventState = (event.status?.type?.state || "pre").toLowerCase();
    const stateDescription = (event.status?.type?.description || "").toLowerCase();
    const period = event.status?.period || 0;
    const eventDate = new Date(event.date);
    const now = new Date();
    const isFutureGame = eventDate > now;
    
    // Check for various live/in-progress indicators - expanded for all sports
    const isLiveIndicator = 
      eventState === "in" || 
      eventState === "live" ||
      stateDescription.includes("in progress") || 
      stateDescription.includes("halftime") ||
      stateDescription.includes("half") ||
      stateDescription.includes("quarter") ||
      stateDescription.includes("period") ||
      stateDescription.includes("end of 1st") ||
      stateDescription.includes("end of 2nd") ||
      stateDescription.includes("end of 3rd") ||
      stateDescription.includes("ot") ||
      stateDescription.includes("overtime") ||
      stateDescription.includes("extra time") ||
      (period > 0 && eventState !== "post" && eventState !== "pre" && eventState !== "scheduled");
    
    // Check for finished indicators  
    const isFinishedIndicator = 
      eventState === "post" || 
      stateDescription === "final" ||
      stateDescription.includes("final/") ||
      stateDescription.includes("end of game") ||
      stateDescription.includes("full time") ||
      stateDescription.includes("game over");
    
    // Future games should always be scheduled, regardless of ESPN's state
    if (isFutureGame && !isLiveIndicator && !isFinishedIndicator) {
      status = "scheduled";
    } else if (isFinishedIndicator) {
      status = "finished";
    } else if (isLiveIndicator) {
      status = "live";
    } else if (eventState === "pre" || stateDescription.includes("scheduled")) {
      status = "scheduled";
    } else {
      // If game is in the future, default to scheduled
      status = isFutureGame ? "scheduled" : "finished";
    }
    
    // Strength comes from the team's record only
    const homeStrength = calculateTeamStrength(homeRecord, homeRecentForm);
    const awayStrength = calculateTeamStrength(awayRecord, awayRecentForm);

    // ESPN's scoreboard has no sportsbook prices. 0 means "no odds available";
    // real prices are attached later from the odds feed (see attachRealOdds).
    const odds = { homeWin: 0, awayWin: 0 };
    
    // Handle score values safely - supports string, number, undefined, null
    const parseScoreMaybe = (scoreValue: string | number | undefined | null): number | null => {
      if (scoreValue === undefined || scoreValue === null) return null;
      
      // Handle number type directly
      if (typeof scoreValue === 'number') {
        return Number.isFinite(scoreValue) ? scoreValue : null;
      }
      
      // Handle string type
      const trimmed = String(scoreValue).trim();
      if (trimmed === "") return null;
      
      const parsed = parseInt(trimmed, 10);
      return Number.isFinite(parsed) ? parsed : null;
    };

    const homeParsed = parseScoreMaybe(homeCompetitor.score);
    const awayParsed = parseScoreMaybe(awayCompetitor.score);

    // For live/finished games, we should have scores - use 0 as fallback only for confirmed live games
    const hasValidScores = homeParsed !== null && awayParsed !== null;
    const shouldHaveScores = status === "live" || status === "finished";
    
    // Generate period display text based on league - uses ESPN's description when meaningful
    const getPeriodDisplay = (): string => {
      const periodNum = event.status?.period || 1;
      const clock = event.status?.displayClock || "";
      const description = event.status?.type?.description || "";

      // ESPN keeps the last clock on finished games; don't show it
      if (status === "finished") return finishedLabel(description);
      
      // ESPN provides accurate descriptions - use them directly when meaningful
      // Examples: "1st Half 15:23", "Halftime", "End of 1st Half", "Q3 5:22", "Final"
      if (description && 
          description !== "Scheduled" && 
          description !== "In Progress" &&
          description !== "Final" &&
          description.toLowerCase() !== "in") {
        return description;
      }
      
      // For generic "In Progress" or missing description, build period + clock display
      if (clock) {
        // NCAAB uses halves (1st half, 2nd half)
        if (league === "NCAAB") {
          if (periodNum === 1) return `1st Half ${clock}`;
          if (periodNum === 2) return `2nd Half ${clock}`;
          return `OT${periodNum - 2} ${clock}`;
        }
        
        // NBA/WNBA use quarters
        if (league === "NBA" || league === "WNBA") {
          if (periodNum <= 4) return `Q${periodNum} ${clock}`;
          return `OT${periodNum - 4} ${clock}`;
        }
        
        // NFL/NCAAF use quarters
        if (league === "NFL" || league === "NCAAF") {
          if (periodNum <= 4) return `Q${periodNum} ${clock}`;
          return `OT ${clock}`;
        }
        
        // NHL uses periods
        if (league === "NHL") {
          if (periodNum <= 3) return `P${periodNum} ${clock}`;
          return `OT ${clock}`;
        }
        
        // Soccer uses halves
        const soccerLeagues = ["SOCCER", "EPL", "LA_LIGA", "SERIE_A", "BUNDESLIGA", "LIGUE_1", "MLS", "CHAMPIONS_LEAGUE"];
        if (soccerLeagues.includes(league)) {
          return periodNum === 1 ? `1H ${clock}` : `2H ${clock}`;
        }
        
        // MLB uses innings
        if (league === "MLB") {
          return `${periodNum}${periodNum === 1 ? 'st' : periodNum === 2 ? 'nd' : periodNum === 3 ? 'rd' : 'th'} ${clock}`;
        }
      }
      
      return description || `Period ${periodNum}`;
    };

    const score =
      shouldHaveScores && hasValidScores
        ? {
            home: homeParsed,
            away: awayParsed,
            period: getPeriodDisplay(),
          }
        : shouldHaveScores 
        ? {
            home: homeParsed ?? 0,
            away: awayParsed ?? 0,
            period: getPeriodDisplay(),
          }
        : undefined;
    
    // Generate more balanced prediction
    const homeTeamFavored = homeStrength > awayStrength;
    const strengthDifference = Math.abs(homeStrength - awayStrength);
    const confidence = 50 + Math.min(25, strengthDifference * 3); // 50-75 range based on strength diff
    
    // Create more realistic projectedScore based on team strength
    const projectedHome = score ? score.home : Math.floor(getExpectedScore(league, homeStrength / 10));
    const projectedAway = score ? score.away : Math.floor(getExpectedScore(league, awayStrength / 10));
    
    
    return {
      id: event.id,
      league,
      homeTeam,
      awayTeam,
      startTime: event.date,
      odds,
      prediction: {
        recommended: homeTeamFavored ? "home" : "away",
        confidence: Math.round(confidence),
        projectedScore: {
          home: projectedHome,
          away: projectedAway,
        },
      },
      status,
      score,
      liveOdds: [],
      openingOdds: espnOpeningOdds(competition.odds?.[0], league),
    };
  } catch (error) {
    logger.error("Error mapping ESPN event: " + String(error));
    // Skip games we can't read instead of inventing one
    return null;
  }
};

// Get expected score based on league and team strength
function getExpectedScore(league: League, strength: number): number {
  switch(league) {
    case "NFL": 
    case "NCAAF":
      return 20 + (strength * 1.2);
    case "NBA": 
    case "NCAAB":
    case "WNBA":
      return 65 + (strength * 2);
    case "MLB": 
      return 3.5 + (strength * 0.4);
    case "NHL": 
      return 2.5 + (strength * 0.3);
    case "SOCCER": 
    case "EPL":
    case "LA_LIGA":
    case "SERIE_A":
    case "BUNDESLIGA":
    case "LIGUE_1":
    case "MLS":
    case "CHAMPIONS_LEAGUE":
      return 1 + (strength * 0.2);
    default:
      return 5 + strength;
  }
}

// Calculate team strength on a scale of 1-10 based on record and recent form
function calculateTeamStrength(record: string, recentForm: string[]): number {
  let strength = 5; // Default neutral
  
  // Parse record if available
  if (record) {
    const parts = record.split('-');
    if (parts.length === 2) {
      const wins = parseInt(parts[0], 10) || 0;
      const losses = parseInt(parts[1], 10) || 0;
      if (wins + losses > 0) {
        // Win percentage impacts strength
        const winPct = wins / (wins + losses);
        strength += (winPct - 0.5) * 6; // -3 to +3 based on record
      }
    }
  }
  
  // Recent form affects strength
  if (recentForm && recentForm.length > 0) {
    const recentWins = recentForm.filter(r => r === 'W').length;
    const formImpact = ((recentWins / recentForm.length) - 0.5) * 3; // -1.5 to +1.5 based on form
    strength += formImpact;
  }
  
  // Constrain to reasonable bounds
  return Math.max(1, Math.min(10, strength));
}
