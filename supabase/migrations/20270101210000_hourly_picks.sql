-- Good prices last minutes, so look every hour from 7 AM to 9 PM Mountain instead of every three hours.
-- Each run costs 3 Odds API credits per league with a game in the next 36 hours: at most about 225 a day.
DO $$
DECLARE job record;
BEGIN
  SELECT jobid, schedule INTO job FROM cron.job WHERE jobname = 'save-predictions-3h';
  IF FOUND THEN
    PERFORM cron.alter_job(job.jobid, schedule := '10 0-4,14-23 * * *');
  END IF;
END $$;
