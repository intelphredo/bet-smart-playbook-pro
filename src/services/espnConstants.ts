
export const ESPN_API_BASE = "https://site.api.espn.com/apis/site/v2/sports";
export const ESPN_API_V2_BASE = "https://site.api.espn.com/apis/v2/sports";

// ESPN Standings Endpoints (using v2 API for full standings data)
export const ESPN_STANDINGS_ENDPOINTS: Record<string, string> = {
  NBA: `${ESPN_API_V2_BASE}/basketball/nba/standings`,
  NFL: `${ESPN_API_V2_BASE}/football/nfl/standings`,
  MLB: `${ESPN_API_V2_BASE}/baseball/mlb/standings`,
  NHL: `${ESPN_API_V2_BASE}/hockey/nhl/standings`,
  SOCCER: `${ESPN_API_V2_BASE}/soccer/eng.1/standings`,
};

/** Scoreboards by league. "groups" asks for every Division I game, not only ranked teams. */
export const ESPN_SCOREBOARD_PATHS: Record<string, string> = {
  NFL: "football/nfl/scoreboard?limit=100",
  NCAAF: "football/college-football/scoreboard?groups=80&limit=300",
  NBA: "basketball/nba/scoreboard?limit=100",
  WNBA: "basketball/wnba/scoreboard?limit=100",
  NCAAB: "basketball/mens-college-basketball/scoreboard?groups=50&limit=500",
  NHL: "hockey/nhl/scoreboard?limit=100",
  MLB: "baseball/mlb/scoreboard?limit=100",
};

export const SPORTSBOOK_LOGOS = {
  draftkings: "https://upload.wikimedia.org/wikipedia/en/f/fd/DraftKings_logo.svg",
  betmgm: "https://upload.wikimedia.org/wikipedia/commons/2/2f/BetMGM_logo.svg",
};
