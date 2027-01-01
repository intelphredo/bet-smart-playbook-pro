import { League, Match, Team } from "@/types/sports";

/** Dozens of colleges share a nickname, so college teams go by their school: "BYU Cougars". */
export const teamTitle = (team: Team, league: League) =>
  (league === "NCAAF" || league === "NCAAB") && team.fullName ? team.fullName : team.name;

export const withTeamTitles = (match: Match): Match => ({
  ...match,
  homeTeam: { ...match.homeTeam, name: teamTitle(match.homeTeam, match.league) },
  awayTeam: { ...match.awayTeam, name: teamTitle(match.awayTeam, match.league) },
});
