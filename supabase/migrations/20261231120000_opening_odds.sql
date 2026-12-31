-- The first price each book showed for a game, kept after the game ends
CREATE TABLE IF NOT EXISTS public.opening_odds (
  event_id text NOT NULL,
  book_id text NOT NULL,
  book_name text NOT NULL,
  league text NOT NULL,
  home_team text NOT NULL,
  away_team text NOT NULL,
  game_start_time timestamptz NOT NULL,
  home_price integer,
  away_price integer,
  home_spread numeric,
  home_spread_price integer,
  away_spread_price integer,
  total numeric,
  over_price integer,
  under_price integer,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, book_id)
);
CREATE INDEX IF NOT EXISTS idx_opening_odds_book_start ON public.opening_odds (book_id, game_start_time);

ALTER TABLE public.opening_odds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Opening odds are public" ON public.opening_odds FOR SELECT USING (true);
REVOKE ALL ON public.opening_odds FROM anon, authenticated;
GRANT SELECT ON public.opening_odds TO anon, authenticated;
GRANT ALL ON public.opening_odds TO service_role;

-- Never overwrites a saved price. Only fills in a market the book hadn't posted before.
CREATE OR REPLACE FUNCTION public.save_opening_odds(p_rows jsonb)
RETURNS void LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.opening_odds AS o (
    event_id, book_id, book_name, league, home_team, away_team, game_start_time,
    home_price, away_price, home_spread, home_spread_price, away_spread_price, total, over_price, under_price
  )
  SELECT event_id, book_id, book_name, league, home_team, away_team, game_start_time,
    home_price, away_price, home_spread, home_spread_price, away_spread_price, total, over_price, under_price
  FROM jsonb_to_recordset(p_rows) AS r(
    event_id text, book_id text, book_name text, league text, home_team text, away_team text,
    game_start_time timestamptz, home_price integer, away_price integer, home_spread numeric,
    home_spread_price integer, away_spread_price integer, total numeric, over_price integer, under_price integer
  )
  ON CONFLICT (event_id, book_id) DO UPDATE SET
    game_start_time = EXCLUDED.game_start_time,
    home_price = CASE WHEN o.home_price IS NULL THEN EXCLUDED.home_price ELSE o.home_price END,
    away_price = CASE WHEN o.home_price IS NULL THEN EXCLUDED.away_price ELSE o.away_price END,
    home_spread = CASE WHEN o.home_spread IS NULL THEN EXCLUDED.home_spread ELSE o.home_spread END,
    home_spread_price = CASE WHEN o.home_spread IS NULL THEN EXCLUDED.home_spread_price ELSE o.home_spread_price END,
    away_spread_price = CASE WHEN o.home_spread IS NULL THEN EXCLUDED.away_spread_price ELSE o.away_spread_price END,
    total = CASE WHEN o.total IS NULL THEN EXCLUDED.total ELSE o.total END,
    over_price = CASE WHEN o.total IS NULL THEN EXCLUDED.over_price ELSE o.over_price END,
    under_price = CASE WHEN o.total IS NULL THEN EXCLUDED.under_price ELSE o.under_price END;
$$;
REVOKE EXECUTE ON FUNCTION public.save_opening_odds(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_opening_odds(jsonb) TO service_role;

-- Catch new games even when nobody is using the app: up to 15 credits a run, 60 a day
SELECT cron.schedule('save-opening-odds-6h', '15 */6 * * *', $$
  SELECT net.http_get(
    url := 'https://pyknizknsygpmodoioae.supabase.co/functions/v1/fetch-odds?league=ALL',
    timeout_milliseconds := 30000);
$$);
