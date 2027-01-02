-- The legs of a parlay as read from a screenshot, so it can be settled from the scores.
ALTER TABLE public.user_bets
  ADD COLUMN IF NOT EXISTS parlay_details jsonb
  CHECK (parlay_details IS NULL OR (jsonb_typeof(parlay_details->'legs') = 'array' AND jsonb_array_length(parlay_details->'legs') <= 25));
