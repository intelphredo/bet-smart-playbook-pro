-- Every price that beat Pinnacle's fair price, as first seen, and Pinnacle's last price before the game.
-- Written by save-predictions from prices it already fetched, so it costs no extra Odds API credits.
CREATE TABLE IF NOT EXISTS public.edge_log (
  id text PRIMARY KEY,
  event_id text NOT NULL,
  league text NOT NULL,
  home_team text NOT NULL,
  away_team text NOT NULL,
  game_start_time timestamptz NOT NULL,
  bet_type text NOT NULL,
  side text NOT NULL,
  line double precision,
  book_id text NOT NULL,
  first_seen_at timestamptz NOT NULL,
  first_odds double precision NOT NULL,
  first_fair_probability double precision NOT NULL,
  first_edge_percent double precision NOT NULL,
  first_sharp_line double precision,
  times_seen integer NOT NULL DEFAULT 1,
  best_edge_percent double precision NOT NULL,
  close_seen_at timestamptz NOT NULL,
  close_fair_probability double precision NOT NULL,
  close_sharp_line double precision,
  close_odds double precision
);
CREATE INDEX IF NOT EXISTS edge_log_event_id_idx ON public.edge_log (event_id);
CREATE INDEX IF NOT EXISTS edge_log_game_start_time_idx ON public.edge_log (game_start_time);

-- No policies: only the server reads and writes it.
ALTER TABLE public.edge_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.edge_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.edge_log TO service_role;
