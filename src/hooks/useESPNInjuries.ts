import { useQuery } from "@tanstack/react-query";
import { ESPN_API_BASE } from "@/services/espnConstants";
import { League, Team } from "@/types/sports";

export interface ESPNInjury {
  id: string;
  player: string;
  position: string;
  status: string;
  detail: string;
  note: string;
  returnDate?: string;
  updatedAt: string;
}

interface TeamReport {
  id: string;
  name: string;
  injuries: ESPNInjury[];
}

const PATHS: Partial<Record<League, string>> = {
  NBA: "basketball/nba",
  NFL: "football/nfl",
  MLB: "baseball/mlb",
  NHL: "hockey/nhl",
  WNBA: "basketball/wnba",
};

/** Colleges don't have to report injuries; what ESPN lists for them is years old. */
export const hasInjuryReports = (league: League) => league in PATHS;

const MAX_AGE_MS = 300 * 24 * 60 * 60_000;
const ORDER = ["Out", "Injured Reserve", "Doubtful", "Questionable", "Day-To-Day", "Probable"];
const rank = (status: string) => (ORDER.indexOf(status) + 1 || ORDER.length + 1);

/* eslint-disable @typescript-eslint/no-explicit-any */
export function readInjuries(data: any, now = Date.now()): TeamReport[] {
  return (data?.injuries ?? []).map((team: any) => ({
    id: String(team.id),
    name: String(team.displayName ?? ""),
    injuries: (team.injuries ?? [])
      .filter((i: any) => i.status && i.status !== "Active" && now - Date.parse(i.date) < MAX_AGE_MS)
      .map((i: any): ESPNInjury => {
        const note = String(i.shortComment ?? "");
        return {
          id: String(i.id),
          player: i.athlete?.displayName ?? "Unknown player",
          position: i.athlete?.position?.abbreviation ?? "",
          status: i.status,
          detail: i.details?.type ?? "",
          note: note.includes(" ") ? note : "", // ESPN sometimes sends just "ir" or "out"
          returnDate: i.details?.returnDate,
          updatedAt: i.date,
        };
      })
      .sort((a: ESPNInjury, b: ESPNInjury) => rank(a.status) - rank(b.status)),
  }));
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** The team's own list. Empty when ESPN has nobody on it. */
export const injuriesFor = (reports: TeamReport[], team: Team) =>
  reports.find(r => r.name === team.name || r.name.endsWith(` ${team.name}`))?.injuries ?? [];

/** One league's injury report, shared by every game in it. */
export function useLeagueInjuries(league: League) {
  return useQuery({
    queryKey: ["injuryReport", league],
    queryFn: async () => {
      const response = await fetch(`${ESPN_API_BASE}/${PATHS[league]}/injuries`, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw new Error(`ESPN injuries: ${response.status}`);
      const reports = readInjuries(await response.json());
      if (reports.length === 0) throw new Error("ESPN sent an empty injury report");
      return reports;
    },
    enabled: hasInjuryReports(league),
    staleTime: 10 * 60_000,
    refetchInterval: 10 * 60_000,
  });
}
