-- Enable pg_cron and schedule automatic 1-minute sweeps for expired seat holds
-- and expired 15-minute waiting list offers. Zero privilege expansion for anon/authenticated.

CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-stale-holds-every-min') THEN
    PERFORM cron.unschedule('expire-stale-holds-every-min');
  END IF;
  PERFORM cron.schedule(
    'expire-stale-holds-every-min',
    '* * * * *',
    $job$SELECT public.expire_stale_holds(NULL);$job$
  );

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-waitlist-offers-every-min') THEN
    PERFORM cron.unschedule('expire-waitlist-offers-every-min');
  END IF;
  PERFORM cron.schedule(
    'expire-waitlist-offers-every-min',
    '* * * * *',
    $job$SELECT public.expire_waitlist_offers(NULL);$job$
  );
END;
$$;
