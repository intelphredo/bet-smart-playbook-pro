/** League names used in the app and their Odds API sport keys. Soccer odds are left out on purpose. */
export const SPORT_KEYS: Record<string, string> = {
  NFL: "americanfootball_nfl",
  NCAAF: "americanfootball_ncaaf",
  CFL: "americanfootball_cfl",
  XFL: "americanfootball_xfl",
  NBA: "basketball_nba",
  NCAAB: "basketball_ncaab",
  WNBA: "basketball_wnba",
  MLB: "baseball_mlb",
  NHL: "icehockey_nhl",
  UFC: "mma_mixed_martial_arts",
  ATP: "tennis_atp_aus_open",
  WTA: "tennis_wta_aus_open",
  PGA: "golf_pga_championship",
};

/** What "ALL" fetches. Each league costs up to 3 credits per load. ODDS_LEAGUES overrides it. */
const DEFAULT_LEAGUES = "NFL,NBA,NHL,NCAAF,NCAAB";
export const ACTIVE_LEAGUES = (Deno.env.get("ODDS_LEAGUES") || DEFAULT_LEAGUES)
  .split(",").map((l) => l.trim()).filter((l) => l in SPORT_KEYS);
