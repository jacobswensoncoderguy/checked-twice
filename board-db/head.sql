-- The family board, whole: schema vestaboard for the database it shares with another app. Made by board-db/build.sh; do not edit by hand.
-- Needs the extensions pg_cron, pg_net and pgcrypto. Remove everything with:
--   select cron.unschedule(jobname) from cron.job where jobname like 'vestaboard%'; drop schema vestaboard cascade;
set local check_function_bodies = false;
