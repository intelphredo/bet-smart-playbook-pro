-- Picks now record the bet, the book, the price and why it was picked, so profit can be checked
ALTER TABLE public.algorithm_predictions
  ADD COLUMN IF NOT EXISTS bet_type text,
  ADD COLUMN IF NOT EXISTS selection_side text,
  ADD COLUMN IF NOT EXISTS line numeric,
  ADD COLUMN IF NOT EXISTS sportsbook text,
  ADD COLUMN IF NOT EXISTS fair_probability numeric,
  ADD COLUMN IF NOT EXISTS edge_percent numeric,
  ADD COLUMN IF NOT EXISTS closing_odds numeric,
  ADD COLUMN IF NOT EXISTS closing_line numeric,
  ADD COLUMN IF NOT EXISTS clv_percentage numeric,
  ADD COLUMN IF NOT EXISTS closing_captured_at timestamptz;

INSERT INTO public.algorithms (id, name, description) VALUES
  ('price-edge-v1', 'EdgeIQ Picks', 'A US sportsbook pays at least 2% more than Pinnacle''s price with its margin removed.')
  ON CONFLICT (id) DO NOTHING;

-- One pick per game, even if two runs overlap
CREATE UNIQUE INDEX IF NOT EXISTS idx_price_edge_one_per_game
  ON public.algorithm_predictions (match_id) WHERE algorithm_id = 'price-edge-v1';
