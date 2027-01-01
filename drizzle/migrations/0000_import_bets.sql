-- Bets imported from a sportsbook can be parlays or props, and were placed before today
ALTER TABLE public.user_bets DROP CONSTRAINT IF EXISTS user_bets_bet_type_check;
ALTER TABLE public.user_bets ADD CONSTRAINT user_bets_bet_type_check
  CHECK (bet_type IN ('moneyline', 'spread', 'total', 'parlay', 'prop'));

GRANT INSERT (placed_at) ON public.user_bets TO authenticated;
