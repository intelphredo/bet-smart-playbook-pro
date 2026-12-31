// Sportradar Standings Service
// Fetches and maps standings data for all sports via edge function

import { API_CONFIGS } from '@/config/apiConfig';
import { SportLeague, SportradarStanding, PlayoffPosition } from '@/types/sportradar';
import { 
  fetchSportradar, 
  getSeasonParams, 
  STANDINGS_CACHE_DURATION 
} from './sportradarCore';


// Map API response to our standings type
const mapApiStanding = (apiStanding: any, league: SportLeague): SportradarStanding => {
  const wins = apiStanding.wins || apiStanding.win || 0;
  const losses = apiStanding.losses || apiStanding.loss || 0;
  const ties = apiStanding.ties || apiStanding.tie || 0;
  const gamesPlayed = wins + losses + ties;

  const playoffMap: Record<string, PlayoffPosition> = {
    'clinched': 'clinched',
    'x': 'clinched',
    'y': 'clinched',
    'z': 'clinched',
    'in': 'in',
    'wildcard': 'wildcard',
    'out': 'out',
    'eliminated': 'eliminated',
    'e': 'eliminated'
  };

  return {
    teamId: apiStanding.team?.id || apiStanding.id || '',
    teamName: apiStanding.team?.name || apiStanding.name || '',
    market: apiStanding.team?.market || apiStanding.market || '',
    alias: apiStanding.team?.alias || apiStanding.alias || '',
    conference: apiStanding.conference?.name || apiStanding.conference || '',
    division: apiStanding.division?.name || apiStanding.division || '',
    wins,
    losses,
    ties: ties > 0 ? ties : undefined,
    winPct: gamesPlayed > 0 ? wins / gamesPlayed : 0,
    gamesBack: apiStanding.games_back || apiStanding.games_behind || 0,
    streak: {
      kind: apiStanding.streak?.type === 'loss' ? 'loss' : 'win',
      length: apiStanding.streak?.length || 0
    },
    homeRecord: `${apiStanding.home?.wins || 0}-${apiStanding.home?.losses || 0}`,
    awayRecord: `${apiStanding.away?.wins || 0}-${apiStanding.away?.losses || 0}`,
    last10: apiStanding.last_10 || `${apiStanding.last_ten_wins || 0}-${apiStanding.last_ten_losses || 0}`,
    pointsFor: apiStanding.points_for || apiStanding.scoring?.points_per_game || 0,
    pointsAgainst: apiStanding.points_against || apiStanding.scoring?.points_against_per_game || 0,
    pointDiff: (apiStanding.points_for || 0) - (apiStanding.points_against || 0),
    confRank: apiStanding.conference?.rank || apiStanding.conference_rank || 0,
    divRank: apiStanding.division?.rank || apiStanding.division_rank || 0,
    playoffPosition: playoffMap[apiStanding.playoff_status?.toLowerCase()] || undefined,
    clinched: apiStanding.clinched || apiStanding.playoff_status === 'clinched'
  };
};

// Fetch league standings via edge function
export const fetchStandings = async (
  league: SportLeague, 
  season?: number
): Promise<SportradarStanding[]> => {
  try {
    const response = await fetchSportradar<any>(
      league,
      'STANDINGS',
      { cacheDuration: STANDINGS_CACHE_DURATION }
    );

    // Extract standings from response (structure varies by sport)
    let standings: any[] = [];

    if (response.data.conferences) {
      // NBA/NFL/NHL format
      response.data.conferences.forEach((conf: any) => {
        if (conf.divisions) {
          conf.divisions.forEach((div: any) => {
            if (div.teams) {
              standings.push(...div.teams.map((team: any) => ({
                ...team,
                conference: conf,
                division: div
              })));
            }
          });
        } else if (conf.teams) {
          standings.push(...conf.teams.map((team: any) => ({
            ...team,
            conference: conf
          })));
        }
      });
    } else if (response.data.standings) {
      standings = response.data.standings;
    } else if (response.data.teams) {
      standings = response.data.teams;
    } else if (response.data.groups) {
      // Soccer format
      response.data.groups.forEach((group: any) => {
        if (group.standings) {
          standings.push(...group.standings);
        }
      });
    }

    return standings.map(s => mapApiStanding(s, league));
  } catch (error) {
    console.error(`[Standings] Error fetching ${league} standings:`, error);
    return [];
  }
};

// Get conference standings
export const getConferenceStandings = async (
  league: SportLeague, 
  conference: string
): Promise<SportradarStanding[]> => {
  const allStandings = await fetchStandings(league);
  return allStandings
    .filter(s => s.conference.toLowerCase() === conference.toLowerCase())
    .sort((a, b) => a.confRank - b.confRank);
};

// Get division standings
export const getDivisionStandings = async (
  league: SportLeague, 
  division: string
): Promise<SportradarStanding[]> => {
  const allStandings = await fetchStandings(league);
  return allStandings
    .filter(s => s.division.toLowerCase() === division.toLowerCase())
    .sort((a, b) => a.divRank - b.divRank);
};

// Get team standing
export const getTeamStanding = async (
  league: SportLeague, 
  teamId: string
): Promise<SportradarStanding | null> => {
  const allStandings = await fetchStandings(league);
  return allStandings.find(s => 
    s.teamId === teamId || 
    s.alias.toLowerCase() === teamId.toLowerCase() ||
    s.teamName.toLowerCase().includes(teamId.toLowerCase())
  ) || null;
};

// Get playoff picture
export const getPlayoffPicture = async (
  league: SportLeague
): Promise<{ in: SportradarStanding[]; wildcard: SportradarStanding[]; out: SportradarStanding[] }> => {
  const allStandings = await fetchStandings(league);
  
  return {
    in: allStandings.filter(s => s.playoffPosition === 'clinched' || s.playoffPosition === 'in'),
    wildcard: allStandings.filter(s => s.playoffPosition === 'wildcard'),
    out: allStandings.filter(s => s.playoffPosition === 'out' || s.playoffPosition === 'eliminated')
  };
};

// Calculate form from recent results
export const getTeamForm = (standing: SportradarStanding): ('W' | 'L' | 'D')[] => {
  const last10 = standing.last10;
  if (!last10) return [];
  
  const [wins, losses] = last10.split('-').map(Number);
  const draws = 10 - wins - losses;
  
  const form: ('W' | 'L' | 'D')[] = [];
  for (let i = 0; i < wins; i++) form.push('W');
  for (let i = 0; i < losses; i++) form.push('L');
  for (let i = 0; i < draws; i++) form.push('D');
  
  return form.slice(0, 5);
};

// Fetch all standings
export const fetchAllStandings = async (): Promise<Record<SportLeague, SportradarStanding[]>> => {
  const leagues: SportLeague[] = ['NBA', 'NFL', 'MLB', 'NHL', 'SOCCER'];
  
  const results = await Promise.all(
    leagues.map(league => fetchStandings(league))
  );

  return leagues.reduce((acc, league, index) => {
    acc[league] = results[index];
    return acc;
  }, {} as Record<SportLeague, SportradarStanding[]>);
};
