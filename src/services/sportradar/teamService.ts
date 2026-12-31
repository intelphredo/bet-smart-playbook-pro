// Sportradar Team Service
// Fetches team profiles, rosters, and depth charts via edge function

import { 
  SportLeague, 
  SportradarTeam, 
  SportradarPlayer,
  SportradarTeamDepthChart,
  SportradarDepthChartPosition
} from '@/types/sportradar';
import { 
  fetchSportradar, 
  CACHE_DURATION 
} from './sportradarCore';



// Map API response to team
const mapApiTeam = (apiTeam: any): SportradarTeam => {
  return {
    id: apiTeam.id || '',
    name: apiTeam.name || '',
    market: apiTeam.market || '',
    alias: apiTeam.alias || apiTeam.abbreviation || '',
    conference: apiTeam.conference?.name || '',
    division: apiTeam.division?.name || '',
    venue: apiTeam.venue ? {
      id: apiTeam.venue.id,
      name: apiTeam.venue.name,
      city: apiTeam.venue.city,
      state: apiTeam.venue.state,
      country: apiTeam.venue.country,
      capacity: apiTeam.venue.capacity || 0,
      surface: apiTeam.venue.surface
    } : undefined,
    coach: apiTeam.coaches?.[0] ? {
      id: apiTeam.coaches[0].id,
      name: apiTeam.coaches[0].full_name || apiTeam.coaches[0].name,
      position: apiTeam.coaches[0].position || 'Head Coach'
    } : undefined,
    logo: apiTeam.logo_url,
    primaryColor: apiTeam.team_colors?.[0]?.hex,
    secondaryColor: apiTeam.team_colors?.[1]?.hex
  };
};

// Map API response to player
const mapApiPlayer = (apiPlayer: any): SportradarPlayer => {
  return {
    id: apiPlayer.id || '',
    name: apiPlayer.name || apiPlayer.full_name || `${apiPlayer.first_name} ${apiPlayer.last_name}`,
    fullName: apiPlayer.full_name || `${apiPlayer.first_name || ''} ${apiPlayer.last_name || ''}`.trim(),
    firstName: apiPlayer.first_name || '',
    lastName: apiPlayer.last_name || '',
    position: apiPlayer.position || apiPlayer.primary_position || '',
    jerseyNumber: apiPlayer.jersey_number?.toString() || '',
    teamId: apiPlayer.team?.id || '',
    height: apiPlayer.height ? `${Math.floor(apiPlayer.height / 12)}-${apiPlayer.height % 12}` : '',
    weight: apiPlayer.weight?.toString() || '',
    birthDate: apiPlayer.birth_date || '',
    experience: apiPlayer.experience || 0,
    status: (apiPlayer.status || 'active').toLowerCase() as any
  };
};

// Fetch team profile via edge function
export const fetchTeamProfile = async (
  league: SportLeague,
  teamId: string
): Promise<SportradarTeam | null> => {
  try {
    const response = await fetchSportradar<any>(
      league,
      'TEAM_PROFILE',
      { 
        cacheDuration: CACHE_DURATION * 4, // Team info doesn't change often
        teamId
      }
    );

    return mapApiTeam(response.data.team || response.data);
  } catch (error) {
    console.error(`[Team] Error fetching team ${teamId}:`, error);
    return null;
  }
};

// Fetch team roster via edge function (uses TEAM_PROFILE endpoint)
export const fetchTeamRoster = async (
  league: SportLeague,
  teamId: string
): Promise<SportradarPlayer[]> => {
  try {
    const response = await fetchSportradar<any>(
      league,
      'TEAM_PROFILE',
      { 
        cacheDuration: CACHE_DURATION * 2,
        teamId
      }
    );

    const players = response.data.players || response.data.roster || [];
    return players.map(mapApiPlayer);
  } catch (error) {
    console.error(`[Team] Error fetching roster for ${teamId}:`, error);
    return [];
  }
};

// Fetch depth chart (not currently supported via edge function)
export const fetchDepthChart = async (
  league: SportLeague,
  teamId: string
): Promise<SportradarTeamDepthChart | null> => {
  // Edge function doesn't currently support depth charts
  console.debug(`[Team] Depth chart not supported via edge function for ${teamId}`);
  return null;
};

// Get team with roster
export const getTeamWithRoster = async (
  league: SportLeague,
  teamId: string
): Promise<{ team: SportradarTeam | null; roster: SportradarPlayer[] }> => {
  const [team, roster] = await Promise.all([
    fetchTeamProfile(league, teamId),
    fetchTeamRoster(league, teamId)
  ]);

  return { team, roster };
};
