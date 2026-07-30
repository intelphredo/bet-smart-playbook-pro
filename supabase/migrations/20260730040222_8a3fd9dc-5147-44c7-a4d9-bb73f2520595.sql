-- 1. algorithm_predictions: restrict writes to service role
DROP POLICY IF EXISTS "Authenticated users can create predictions" ON public.algorithm_predictions;
DROP POLICY IF EXISTS "Authenticated users can update predictions" ON public.algorithm_predictions;

CREATE POLICY "Service role can create predictions"
  ON public.algorithm_predictions FOR INSERT
  WITH CHECK (((current_setting('request.jwt.claims', true))::jsonb ->> 'role') = 'service_role');

CREATE POLICY "Service role can update predictions"
  ON public.algorithm_predictions FOR UPDATE
  USING (((current_setting('request.jwt.claims', true))::jsonb ->> 'role') = 'service_role')
  WITH CHECK (((current_setting('request.jwt.claims', true))::jsonb ->> 'role') = 'service_role');

REVOKE INSERT, UPDATE, DELETE ON public.algorithm_predictions FROM authenticated, anon;
GRANT SELECT ON public.algorithm_predictions TO anon, authenticated;
GRANT ALL ON public.algorithm_predictions TO service_role;

-- 2. scheduled_job_logs: no authenticated reads
DROP POLICY IF EXISTS "Authenticated users can view job logs" ON public.scheduled_job_logs;
REVOKE ALL ON public.scheduled_job_logs FROM authenticated, anon;
GRANT ALL ON public.scheduled_job_logs TO service_role;

-- 3. storage: avatars bucket must not be listable
DROP POLICY IF EXISTS "Avatar images are publicly accessible" ON storage.objects;
CREATE POLICY "Users can view their own avatar files"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (auth.uid())::text);

-- 4. Revoke EXECUTE on internal SECURITY DEFINER functions from anon/authenticated/public
REVOKE ALL ON FUNCTION public.trigger_save_predictions() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trigger_grade_predictions() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trigger_record_odds() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.manual_record_odds() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_cron_job_status() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cleanup_rate_limits() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cleanup_old_odds_history() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cleanup_old_job_logs() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.clean_expired_weather_cache() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recalculate_user_betting_stats(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_rate_limit(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_betting_stats() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trigger_update_betting_stats() FROM PUBLIC, anon, authenticated;

-- Keep user-facing, self-scoped functions callable by signed-in users only
REVOKE ALL ON FUNCTION public.get_user_preferences(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_user_preference(uuid, text[], jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.increment_usage(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_daily_usage(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_clv_leaderboard() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_user_preferences(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_user_preference(uuid, text[], jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.increment_usage(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_daily_usage(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_clv_leaderboard() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, text, integer, integer) TO service_role;