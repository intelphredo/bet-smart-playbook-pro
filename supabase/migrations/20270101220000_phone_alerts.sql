-- Phone alerts (Web Push).

-- The key pair that identifies EdgeIQ to Apple, Google and Mozilla. Created by the server on
-- first use. No policies: only the service role can read it.
CREATE TABLE IF NOT EXISTS public.push_keys (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  public_key text NOT NULL,
  private_key jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.push_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.push_keys TO service_role;

ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS endpoint text GENERATED ALWAYS AS (subscription->>'endpoint') STORED,
  ADD COLUMN IF NOT EXISTS prices boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS results boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS books text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS paused_until timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS push_subscriptions_endpoint_key ON public.push_subscriptions (endpoint);

-- The server posts to these addresses, so only the server may save them, after checking them.
DROP POLICY IF EXISTS "Users can create their own subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can update their own subscriptions" ON public.push_subscriptions;
REVOKE INSERT, UPDATE ON public.push_subscriptions FROM anon, authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;

-- What each device was already told, so a game is announced once and never too often.
CREATE TABLE IF NOT EXISTS public.push_sent (
  subscription_id uuid NOT NULL REFERENCES public.push_subscriptions(id) ON DELETE CASCADE,
  event_id text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subscription_id, event_id)
);
ALTER TABLE public.push_sent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_sent FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.push_sent TO service_role;
