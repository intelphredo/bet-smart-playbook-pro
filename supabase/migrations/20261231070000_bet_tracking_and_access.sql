-- 1. What a bet needs so it can be graded and compared with the closing line
ALTER TABLE public.user_bets
  ADD COLUMN IF NOT EXISTS odds_event_id text,
  ADD COLUMN IF NOT EXISTS selection_side text,
  ADD COLUMN IF NOT EXISTS line numeric,
  ADD COLUMN IF NOT EXISTS home_team text,
  ADD COLUMN IF NOT EXISTS away_team text,
  ADD COLUMN IF NOT EXISTS game_start_time timestamptz,
  ADD COLUMN IF NOT EXISTS closing_line numeric,
  ADD COLUMN IF NOT EXISTS closing_captured_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_user_bets_pending_start
  ON public.user_bets (game_start_time) WHERE status = 'pending';

-- Earlier values compared mismatched prices, so they are not closing line value
UPDATE public.user_bets
  SET closing_odds = NULL, clv_percentage = NULL
  WHERE closing_captured_at IS NULL AND (closing_odds IS NOT NULL OR clv_percentage IS NOT NULL);

-- 2. The real price behind each saved prediction, used by the backtests
ALTER TABLE public.algorithm_predictions
  ADD COLUMN IF NOT EXISTS odds_at_prediction integer;

-- 3. Users may edit their name, picture and settings, not their subscription
REVOKE INSERT, UPDATE ON public.profiles FROM anon, authenticated;
GRANT INSERT (id, email, full_name, avatar_url) ON public.profiles TO authenticated;
GRANT UPDATE (full_name, avatar_url, preferences, updated_at) ON public.profiles TO authenticated;

-- 4. Usage limits are counted only by increment_usage()
REVOKE INSERT, UPDATE, DELETE ON public.usage_tracking FROM anon, authenticated;

-- 5. Users log and settle their own bets; closing prices come only from the server
REVOKE INSERT, UPDATE ON public.user_bets FROM anon, authenticated;
GRANT INSERT (
  user_id, match_id, match_title, league, bet_type, selection, odds_at_placement, stake,
  potential_payout, sportsbook, status, result_profit, settled_at, notes, model_confidence,
  model_ev_percentage, kelly_stake_recommended, odds_event_id, selection_side, line,
  home_team, away_team, game_start_time
) ON public.user_bets TO authenticated;
GRANT UPDATE (status, result_profit, settled_at, notes, updated_at) ON public.user_bets TO authenticated;

-- 6. Check for closing prices every 10 minutes and grade twice an hour. Neither call needs
-- a key: the functions take no input and do nothing unless a tracked bet is due.
SELECT cron.schedule('capture-closing-odds-job', '*/10 * * * *', $$
  SELECT net.http_post(
    url := 'https://pyknizknsygpmodoioae.supabase.co/functions/v1/capture-closing-odds',
    headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb);
$$);
SELECT cron.schedule('grade-bets-job', '5,35 * * * *', $$
  SELECT net.http_post(
    url := 'https://pyknizknsygpmodoioae.supabase.co/functions/v1/grade-bets',
    headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb);
$$);
