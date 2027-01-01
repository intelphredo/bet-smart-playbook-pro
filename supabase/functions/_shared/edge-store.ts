import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import type { FeedEvent } from "./bet-math.ts";
import { type EdgeRow, edgeRows } from "./edge-log.ts";

/** Games read at once. One request returns at most 1,000 rows, and a game has far fewer than 100. */
const GAMES_PER_READ = 10;

/** Logs new edges and refreshes the ones already logged. Returns how many rows it wrote. */
export async function saveEdges(supabase: SupabaseClient, events: FeedEvent[], league: string): Promise<number> {
  let written = 0;
  for (let i = 0; i < events.length; i += GAMES_PER_READ) {
    const games = events.slice(i, i + GAMES_PER_READ);
    const { data, error } = await supabase.from("edge_log").select("*").in("event_id", games.map((g) => g.id));
    if (error) throw error;
    const logged = (data ?? []) as EdgeRow[];
    const now = Date.now();
    const rows = games.flatMap((game) => edgeRows(game, logged.filter((r) => r.event_id === game.id), league, now));
    if (rows.length === 0) continue;
    const { error: writeError } = await supabase.from("edge_log").upsert(rows, { onConflict: "id" });
    if (writeError) throw writeError;
    written += rows.length;
  }
  return written;
}
