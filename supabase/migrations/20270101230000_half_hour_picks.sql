-- Look for picks every half hour, at :10 and :40, from 7:10 AM to 9:40 PM Mountain standard time.
-- Each run costs 3 Odds API credits per league with a game in the next 36 hours: at most about 450 a day.
DO $$
DECLARE job record;
BEGIN
  SELECT jobid, schedule INTO job FROM cron.job WHERE jobname = 'save-predictions-3h';
  IF FOUND THEN
    PERFORM cron.alter_job(job.jobid, schedule := '10,40 0-4,14-23 * * *');
  END IF;
END $$;
