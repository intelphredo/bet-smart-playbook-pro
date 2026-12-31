import { useQuery } from "@tanstack/react-query";

export interface RankedTeam {
  rank: number;
  previousRank: number;
  teamId: string;
  teamName: string;
  teamAbbreviation: string;
  teamLogo: string;
  record: string;
  points: number;
  firstPlaceVotes: number;
  trend: "up" | "down" | "same" | "new";
  trendAmount: number;
}

export interface RankingsData {
  pollName: string;
  pollType: string;
  headline: string;
  lastUpdated: string;
  teams: RankedTeam[];
}

interface ESPNRankingsResponse {
  rankings: Array<{
    id: string;
    name: string;
    shortName: string;
    type: string;
    headline: string;
    date: string;
    ranks: Array<{
      current: number;
      previous: number;
      points: number;
      firstPlaceVotes: number;
      trend: string;
      team: {
        id: string;
        uid: string;
        location: string;
        name: string;
        nickname: string;
        abbreviation: string;
        color: string;
        logo: string;
        recordSummary: string;
      };
    }>;
  }>;
}

const ESPN_RANKINGS_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/rankings";

const fetchNCAABRankings = async (): Promise<RankingsData[]> => {
  try {
    const response = await fetch(ESPN_RANKINGS_URL);
    
    if (!response.ok) {
      throw new Error(`Failed to fetch rankings: ${response.status}`);
    }
    
    const data: ESPNRankingsResponse = await response.json();
    
    if (!data.rankings || data.rankings.length === 0) {
      return [];
    }
    
    return data.rankings.map(ranking => ({
      pollName: ranking.name,
      pollType: ranking.type,
      headline: ranking.headline,
      lastUpdated: ranking.date,
      teams: ranking.ranks.slice(0, 25).map(rank => {
        const trendValue = rank.previous > 0 ? rank.previous - rank.current : 0;
        let trend: RankedTeam["trend"] = "same";
        
        if (rank.previous === 0 || rank.trend === "new") {
          trend = "new";
        } else if (trendValue > 0) {
          trend = "up";
        } else if (trendValue < 0) {
          trend = "down";
        }
        
        return {
          rank: rank.current,
          previousRank: rank.previous,
          teamId: rank.team.id,
          teamName: rank.team.location + " " + rank.team.nickname,
          teamAbbreviation: rank.team.abbreviation,
          teamLogo: rank.team.logo,
          record: rank.team.recordSummary || "",
          points: rank.points,
          firstPlaceVotes: rank.firstPlaceVotes || 0,
          trend,
          trendAmount: Math.abs(trendValue),
        };
      }),
    }));
  } catch (error) {
    console.error("Error fetching NCAAB rankings:", error);
    return [];
  }
};

export const useNCAABRankings = () => {
  return useQuery({
    queryKey: ["ncaab-rankings"],
    queryFn: fetchNCAABRankings,
    staleTime: 1000 * 60 * 60, // 1 hour
    gcTime: 1000 * 60 * 60 * 24, // 24 hours
  });
};

// Get ranking for a specific team by name or abbreviation
export const getTeamRanking = (rankings: RankingsData[] | undefined, teamName: string): number | null => {
  if (!rankings || rankings.length === 0) return null;
  
  const apPoll = rankings.find(r => r.pollType === "ap") || rankings[0];
  const normalizedSearch = teamName.toLowerCase().trim();
  
  const team = apPoll.teams.find(t => 
    t.teamName.toLowerCase().includes(normalizedSearch) ||
    t.teamAbbreviation.toLowerCase() === normalizedSearch
  );
  
  return team?.rank ?? null;
};
