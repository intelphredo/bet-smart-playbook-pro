import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SavedOpening } from "@/utils/betting/openingOdds";

const DAY_MS = 24 * 60 * 60 * 1000;
const FIVE_MINUTES = 5 * 60 * 1000;

/** DraftKings' first saved line for every recent and upcoming game. One shared request. */
export function useOpeningOdds(): SavedOpening[] {
  const { data } = useQuery({
    queryKey: ["openingOdds"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("opening_odds")
        .select("*")
        .eq("book_id", "draftkings")
        .gt("game_start_time", new Date(Date.now() - 4 * DAY_MS).toISOString())
        .order("game_start_time", { ascending: true })
        .limit(1000);
      if (error) throw error;
      return data;
    },
    staleTime: FIVE_MINUTES,
  });
  return data ?? [];
}

/** Every book's first saved line for the given games. */
export function useOpeningOddsByBook(eventIds: string[]): SavedOpening[] {
  const ids = [...new Set(eventIds)].sort();
  const { data } = useQuery({
    queryKey: ["openingOddsByBook", ids],
    queryFn: async () => {
      const { data, error } = await supabase.from("opening_odds").select("*").in("event_id", ids);
      if (error) throw error;
      return data;
    },
    enabled: ids.length > 0,
    staleTime: FIVE_MINUTES,
  });
  return data ?? [];
}
