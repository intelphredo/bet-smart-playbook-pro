import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PICK_ALGORITHM_ID } from "@/utils/betting/pickRecord";

const PAGE = 1000; // the most rows one request returns

export interface SavedPick {
  id: string;
  match_id: string;
  match_title: string | null;
  league: string | null;
  prediction: string | null;
  bet_type: string | null;
  selection_side: string | null;
  sportsbook: string | null;
  odds_at_prediction: number | null;
  fair_probability: number | null;
  edge_percent: number | null;
  clv_percentage: number | null;
  closing_odds: number | null;
  closing_line: number | null;
  line: number | null;
  status: string;
  predicted_at: string;
  game_start_time: string | null;
  actual_score_home: number | null;
  actual_score_away: number | null;
}

const COLUMNS = "id, match_id, match_title, league, prediction, bet_type, selection_side, sportsbook, odds_at_prediction, fair_probability, edge_percent, " +
  "clv_percentage, closing_odds, closing_line, line, status, predicted_at, game_start_time, actual_score_home, actual_score_away";

/** Every pick EdgeIQ has made under the current rule, newest first. Losses included. */
export function usePicks() {
  return useQuery({
    queryKey: ["picks", PICK_ALGORITHM_ID],
    queryFn: async () => {
      const picks: SavedPick[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from("algorithm_predictions")
          .select(COLUMNS)
          .eq("algorithm_id", PICK_ALGORITHM_ID)
          .order("predicted_at", { ascending: false })
          .order("id")
          .range(from, from + PAGE - 1)
          .returns<SavedPick[]>();
        if (error) throw error;
        picks.push(...data);
        if (data.length < PAGE) return picks;
      }
    },
    staleTime: 5 * 60_000,
  });
}

/** The retired models' record. Only the newest of them stored a price. */
export function useRetiredRecord() {
  return useQuery({
    queryKey: ["retiredPicks"],
    queryFn: async () => {
      const count = async (status: string) => {
        const { count, error } = await supabase
          .from("algorithm_predictions")
          .select("id", { count: "exact", head: true })
          .neq("algorithm_id", PICK_ALGORITHM_ID)
          .eq("status", status);
        if (error) throw error;
        return count ?? 0;
      };
      const [won, lost, priced] = await Promise.all([
        count("won"),
        count("lost"),
        supabase
          .from("algorithm_predictions")
          .select("status, odds_at_prediction")
          .neq("algorithm_id", PICK_ALGORITHM_ID)
          .not("odds_at_prediction", "is", null)
          .in("status", ["won", "lost"]),
      ]);
      if (priced.error) throw priced.error;
      return { won, lost, priced: priced.data };
    },
    staleTime: 60 * 60_000,
  });
}
