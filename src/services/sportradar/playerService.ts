// Sportradar Player Service
// Fetches player profiles, stats, and league leaders via edge function

import { API_CONFIGS } from '@/config/apiConfig';
import { 
  SportLeague, 
  SportradarPlayer, 
  SportradarPlayerStats,
  SportradarLeagueLeader 
} from '@/types/sportradar';
import { 
  fetchSportradar, 
  getSeasonParams, 
  CACHE_DURATION 
} from './sportradarCore';



// Map API response to player
const mapApiPlayer = (apiPlayer: any): SportradarPlayer => {
  return {
    id: apiPlayer.id || '',
    name: apiPlayer.name || apiPlayer.full_name || `${apiPlayer.first_name} ${apiPlayer.last_name}`,
    fullName: apiPlayer.full_name || `${apiPlayer.first_name || ''} ${apiPlayer.last_name || ''}`.trim(),
    firstName: apiPlayer.first_name || '',
    lastName: apiPlayer.last_name || '',
    position: apiPlayer.position || apiPlayer.primary_position || '',
    primaryPosition: apiPlayer.primary_position,
    jerseyNumber: apiPlayer.jersey_number?.toString() || '',
    teamId: apiPlayer.team?.id || '',
    teamName: apiPlayer.team?.name || '',
    height: apiPlayer.height ? `${Math.floor(apiPlayer.height / 12)}-${apiPlayer.height % 12}` : '',
    weight: apiPlayer.weight?.toString() || '',
    birthDate: apiPlayer.birth_date || apiPlayer.birthdate || '',
    birthPlace: apiPlayer.birth_place,
    college: apiPlayer.college,
    draftYear: apiPlayer.draft?.year,
    draftRound: apiPlayer.draft?.round,
    draftPick: apiPlayer.draft?.pick,
    experience: apiPlayer.experience || 0,
    status: (apiPlayer.status || 'active').toLowerCase() as any,
    injuryStatus: apiPlayer.injury_status,
    photoUrl: apiPlayer.headshot_url || apiPlayer.photo_url
  };
};

// Fetch player profile via edge function
export const fetchPlayerProfile = async (
  league: SportLeague,
  playerId: string
): Promise<SportradarPlayer | null> => {
  try {
    const response = await fetchSportradar<any>(
      league,
      'PLAYER_PROFILE',
      { 
        cacheDuration: CACHE_DURATION,
        playerId
      }
    );

    return mapApiPlayer(response.data.player || response.data);
  } catch (error) {
    console.error(`[Player] Error fetching player ${playerId}:`, error);
    return null;
  }
};

// Fetch league leaders via edge function
export const fetchLeagueLeaders = async (
  league: SportLeague,
  category?: string
): Promise<SportradarLeagueLeader[]> => {
  try {
    const response = await fetchSportradar<any>(
      league,
      'LEADERS',
      { cacheDuration: CACHE_DURATION * 2 } // Leaders don't change often
    );

    // Map response to our format
    const leaders: SportradarLeagueLeader[] = [];
    const categories = response.data.categories || response.data.leaders || [];

    categories.forEach((cat: any) => {
      const categoryName = cat.name || cat.type || cat.category;
      const players = (cat.leaders || cat.players || []).map((p: any, idx: number) => ({
        rank: p.rank || idx + 1,
        player: mapApiPlayer(p.player || p),
        value: p.value || p.avg || p.total || 0,
        displayValue: `${p.value || p.avg || p.total || 0}`
      }));

      if (players.length > 0) {
        leaders.push({
          category: categoryName.toLowerCase().replace(/\s+/g, '_'),
          categoryDisplayName: categoryName,
          league,
          players
        });
      }
    });

    return category 
      ? leaders.filter(l => l.category === category)
      : leaders;
  } catch (error) {
    console.error(`[Player] Error fetching league leaders:`, error);
    return [];
  }
};

// Search players (simple implementation using mock data)
export const searchPlayers = async (
  query: string,
  league?: SportLeague
): Promise<SportradarPlayer[]> => {
  // For real API, this would need to search through team rosters
  // or use a dedicated search endpoint if available
  console.log(`[Player] Search not implemented for API: ${query}`);
  return [];
};
