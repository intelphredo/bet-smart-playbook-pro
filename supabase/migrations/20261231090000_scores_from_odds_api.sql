-- Picks need their start time so results are only looked up once a game may be over
ALTER TABLE public.algorithm_predictions ADD COLUMN IF NOT EXISTS game_start_time timestamptz;
CREATE INDEX IF NOT EXISTS idx_algorithm_predictions_pending_start
  ON public.algorithm_predictions (game_start_time) WHERE status = 'pending';

-- Duplicates and jobs that can't work: save-predictions-job always failed on a missing setting,
-- record-odds-job repeats record-odds-every-15-min, and scheduler-master-job re-ran every other job
SELECT cron.unschedule(jobid) FROM cron.job
  WHERE jobname IN ('save-predictions-job', 'record-odds-job', 'save-predictions-hourly', 'grade-predictions-15min');

SELECT cron.schedule('save-predictions-3h', '10 */3 * * *', $$SELECT public.trigger_save_predictions();$$);
SELECT cron.schedule('grade-predictions-2h', '20 */2 * * *', $$SELECT public.trigger_grade_predictions();$$);

-- Line movement checks read saved odds only, so they cost nothing
SELECT cron.schedule('scheduler-master-job', '*/30 * * * *', $$
  SELECT net.http_post(
    url := 'https://pyknizknsygpmodoioae.supabase.co/functions/v1/scheduler-master',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"task": "line-detector"}'::jsonb);
$$);
