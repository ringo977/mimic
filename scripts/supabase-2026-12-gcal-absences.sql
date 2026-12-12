-- ============================================================
-- MiMic Lab Manager — absences / smart working on Google Calendar (12/12/2026)
-- ============================================================
-- Marco: "vorrei che il calendario delle assenze/SW fosse riportato sul nostro
-- calendario google, così che possiamo vedere ovunque la cosa, senza passare
-- da portale".
--
-- One way, portal → Google. The portal stays the only place where absences
-- are requested, approved and cancelled.
--
-- How it works
--   · pg_cron runs gcal_sync_tick() every minute. It compares a fingerprint
--     of the events that should be on the calendar with the last one synced
--     and, when they differ (or every 6 hours anyway), calls the Edge
--     Function "gcal-sync" through pg_net.
--   · The Edge Function (supabase/functions/gcal-sync/index.ts) asks
--     gcal_sync_begin() for the work, makes the Google calendar match it
--     (insert / update / delete of its own events only) and reports to
--     gcal_sync_finish().
--   · The caller of the Edge Function decides nothing: without a request
--     pending here, gcal_sync_begin() answers "nothing to do". So the
--     function needs no shared secret and is deployed without "Verify JWT".
--
-- What goes on the calendar
--   · approved and auto-approved absences only (never pending / rejected /
--     cancelled), from 60 days ago onwards;
--   · title "<Name> — Smart working | Vacation | Trip / conference | Absent".
--     Day off, short leave and sick leave are all "Absent": sick leave is
--     health data and must not be recognisable outside the portal;
--   · no notes, no handover, no reason;
--   · all-day events, except short leave and half-day smart working (timed,
--     Europe/Rome).
--
-- ONE-TIME SETUP (Marco) — see the steps in the chat / README:
--   1. Google: service account + JSON key, calendar shared with it
--      ("Make changes to events").
--   2. Supabase: deploy the Edge Function gcal-sync (Verify JWT off) and add
--      the secrets GOOGLE_SERVICE_ACCOUNT_JSON and GCAL_CALENDAR_ID.
--   3. Run this script.
--
-- Everyday checks (SQL Editor):
--   SELECT * FROM gcal_sync_status();     -- state, last sync, last result
--   SELECT gcal_sync_now();               -- sync now (also resets the retry delay)
--   UPDATE gcal_sync_state SET enabled = false;   -- switch off (true = back on)
--
-- Safe to run from the SQL Editor; re-runnable (keeps the sync state).
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- ------------------------------------------------------------
-- 1. State (single row). No policy: only the functions below and the
--    service role read or write it.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gcal_sync_state (
  id              boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled         boolean NOT NULL DEFAULT true,
  function_url    text    NOT NULL,
  days_back       integer NOT NULL DEFAULT 60,     -- how far in the past events are kept in step
  synced_fp       text,                            -- fingerprint of the last set fully synced
  pending         boolean NOT NULL DEFAULT false,  -- a call to the Edge Function is on its way
  request_id      bigint,                          -- pg_net request: answer in net._http_response
  requested_at    timestamptz,
  lease_token     uuid,                            -- the run in progress
  lease_until     timestamptz,
  last_run_at     timestamptz,
  last_ok_at      timestamptz,
  fail_count      integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,                     -- retry delay after a failure (2, 4, 8 … 60 min)
  last_status     text,                            -- 'ok' | 'partial' | 'error: …'
  last_detail     jsonb
);
ALTER TABLE gcal_sync_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gcal_sync_state FROM PUBLIC, anon, authenticated;

-- The project ref is the public one of the site (NEXT_PUBLIC_SUPABASE_URL).
-- On a new project (disaster recovery) change it here.
INSERT INTO gcal_sync_state (id, function_url)
VALUES (true, 'https://vfruyyrpriymhmelgidr.supabase.co/functions/v1/gcal-sync')
ON CONFLICT (id) DO UPDATE SET function_url = EXCLUDED.function_url;

-- ------------------------------------------------------------
-- 2. What should be on the calendar
-- ------------------------------------------------------------
-- 'YYYY-MM-DD…' text → date, NULL instead of an error on odd values
CREATE OR REPLACE FUNCTION gcal_date(p text)
RETURNS date LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF left(coalesce(p, ''), 10) !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN NULL; END IF;
  RETURN left(p, 10)::date;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

-- 9.5 → '09:30'
CREATE OR REPLACE FUNCTION gcal_hhmm(p numeric)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT lpad(floor(p)::int::text, 2, '0') || ':' || lpad(least(59, round((p - floor(p)) * 60))::int::text, 2, '0');
$$;

-- One row per event: the Google event resource and its hash. The Edge
-- Function adds the private properties that mark the event as ours.
CREATE OR REPLACE FUNCTION gcal_desired_events(p_from date)
RETURNS TABLE (absence_id text, hash text, event jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH src AS (
    SELECT a.id,
           coalesce(nullif(btrim(u.name), ''), nullif(btrim(a.user_name), ''), 'Lab member') AS who,
           a.type,
           gcal_date(a.start_date) AS d1,
           greatest(gcal_date(a.start_date), coalesce(gcal_date(a.end_date), gcal_date(a.start_date))) AS d2,
           a.start_hour AS h1,
           a.end_hour   AS h2
      FROM absences a
      LEFT JOIN lab_users u ON u.id = a.user_id
     WHERE a.status IN ('approved', 'auto_approved')
  ), ev AS (
    SELECT s.*,
           -- short leave and half-day smart working: a timed event
           coalesce(s.type IN ('hours', 'smart_working') AND s.d1 = s.d2
                    AND s.h1 >= 0 AND s.h2 > s.h1 AND s.h2 <= 24, false) AS timed
      FROM src s
     WHERE s.d1 IS NOT NULL AND s.d2 >= p_from
  ), body AS (
    SELECT e.id, e.d1, jsonb_build_object(
             'summary', e.who || ' — ' || CASE e.type
                          WHEN 'smart_working' THEN 'Smart working' || CASE WHEN NOT e.timed THEN '' WHEN e.h1 < 13 THEN ' (morning)' ELSE ' (afternoon)' END
                          WHEN 'vacation'      THEN 'Vacation'
                          WHEN 'trip'          THEN 'Trip / conference'
                          ELSE 'Absent'          -- day_off, hours, sick: not told apart on purpose
                        END,
             'description', 'From the MiMic Lab Manager (Absences). This event is kept in step automatically: to change or cancel it, use the portal — https://www.mimic.polimi.it/lab/',
             'start', CASE WHEN e.timed
                        THEN jsonb_build_object('dateTime', e.d1::text || 'T' || gcal_hhmm(e.h1) || ':00', 'timeZone', 'Europe/Rome')
                        ELSE jsonb_build_object('date', e.d1::text) END,
             'end',   CASE WHEN e.timed
                        THEN jsonb_build_object('dateTime', CASE WHEN e.h2 >= 24 THEN (e.d1 + 1)::text || 'T00:00:00'
                                                                 ELSE e.d1::text || 'T' || gcal_hhmm(e.h2) || ':00' END,
                                                'timeZone', 'Europe/Rome')
                        ELSE jsonb_build_object('date', (e.d2 + 1)::text) END,   -- all-day end is exclusive
             'transparency', 'transparent',   -- never marks anybody as busy
             'colorId', CASE e.type WHEN 'smart_working' THEN '9' WHEN 'vacation' THEN '3' WHEN 'trip' THEN '7' ELSE '8' END
           ) AS event
      FROM ev e
  )
  SELECT b.id, md5(b.event::text), b.event
    FROM body b
   ORDER BY b.d1, b.id;
$$;
REVOKE ALL ON FUNCTION gcal_desired_events(date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION gcal_sync_fingerprint(p_from date)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT md5(coalesce(string_agg(d.absence_id || ':' || d.hash, ',' ORDER BY d.absence_id), ''))
    FROM gcal_desired_events(p_from) d;
$$;
REVOKE ALL ON FUNCTION gcal_sync_fingerprint(date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION gcal_sync_window()
RETURNS date
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (now() AT TIME ZONE 'Europe/Rome')::date - coalesce((SELECT days_back FROM gcal_sync_state WHERE id), 60);
$$;
REVOKE ALL ON FUNCTION gcal_sync_window() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------
-- 3. The run, as seen by the Edge Function (service role only)
-- ------------------------------------------------------------
-- Takes the run if one was requested and none is in progress.
CREATE OR REPLACE FUNCTION gcal_sync_begin()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  tok    uuid := gen_random_uuid();
  from_d date;
  evs    jsonb;
BEGIN
  UPDATE gcal_sync_state
     SET pending = false, lease_token = tok, lease_until = now() + interval '3 minutes'
   WHERE id AND enabled AND pending AND (lease_until IS NULL OR lease_until < now());
  IF NOT FOUND THEN
    RETURN jsonb_build_object('run', false);
  END IF;

  from_d := gcal_sync_window();
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.absence_id, 'hash', d.hash, 'event', d.event)), '[]'::jsonb)
    INTO evs
    FROM gcal_desired_events(from_d) d;

  RETURN jsonb_build_object('run', true, 'token', tok, 'window_start', from_d,
                            'fingerprint', gcal_sync_fingerprint(from_d), 'events', evs);
END;
$$;
REVOKE ALL ON FUNCTION gcal_sync_begin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION gcal_sync_begin() TO service_role;

-- Retry delay after the n-th failure in a row: 2, 4, 8, 16, 32, 60 minutes
CREATE OR REPLACE FUNCTION gcal_sync_backoff(p_failures integer)
RETURNS interval LANGUAGE sql IMMUTABLE AS $$
  SELECT make_interval(mins => least(60, (2 ^ least(greatest(p_failures, 1), 6))::int));
$$;

CREATE OR REPLACE FUNCTION gcal_sync_finish(p_token uuid, p_ok boolean, p_partial boolean, p_fingerprint text, p_detail jsonb)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  done boolean := coalesce(p_ok, false) AND NOT coalesce(p_partial, false);
BEGIN
  UPDATE gcal_sync_state
     SET lease_token     = NULL,
         lease_until     = NULL,
         last_run_at     = now(),
         last_detail     = p_detail,
         last_status     = CASE WHEN NOT coalesce(p_ok, false) THEN 'error: ' || coalesce(p_detail ->> 'error', 'unknown')
                                WHEN coalesce(p_partial, false) THEN 'partial'
                                ELSE 'ok' END,
         synced_fp       = CASE WHEN done THEN p_fingerprint ELSE synced_fp END,
         last_ok_at      = CASE WHEN done THEN now() ELSE last_ok_at END,
         fail_count      = CASE WHEN coalesce(p_ok, false) THEN 0 ELSE fail_count + 1 END,
         next_attempt_at = CASE WHEN coalesce(p_ok, false) THEN NULL ELSE now() + gcal_sync_backoff(fail_count + 1) END
   WHERE id AND lease_token = p_token;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION gcal_sync_finish(uuid, boolean, boolean, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION gcal_sync_finish(uuid, boolean, boolean, text, jsonb) TO service_role;

-- ------------------------------------------------------------
-- 4. The clock (cron, every minute)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION gcal_sync_fail(p_message text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE gcal_sync_state
     SET pending = false, lease_token = NULL, lease_until = NULL,
         last_run_at = now(), last_status = 'error: ' || p_message, last_detail = jsonb_build_object('error', p_message),
         fail_count = fail_count + 1, next_attempt_at = now() + gcal_sync_backoff(fail_count + 1)
   WHERE id;
$$;
REVOKE ALL ON FUNCTION gcal_sync_fail(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION gcal_sync_tick(p_force boolean DEFAULT false)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  s    gcal_sync_state;
  why  text;
  code integer;
  body text;
  tout boolean;
  err  text;
  fp   text;
  req  bigint;
BEGIN
  SELECT * INTO s FROM gcal_sync_state WHERE id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not installed'; END IF;
  IF NOT s.enabled THEN RETURN 'disabled'; END IF;

  IF s.lease_until IS NOT NULL AND s.lease_until > now() THEN
    RETURN 'running';
  END IF;

  IF s.lease_token IS NOT NULL THEN
    -- a run started and never reported back
    why := 'the sync started but did not finish (Edge Function timeout or crash)';
    PERFORM gcal_sync_fail(why);
    IF NOT p_force THEN RETURN 'error: ' || why; END IF;

  ELSIF s.pending THEN
    IF s.requested_at > now() - interval '90 seconds' THEN
      IF NOT p_force THEN RETURN 'requested, waiting for the Edge Function'; END IF;
    ELSE
      -- the call never reached gcal_sync_begin(): read what pg_net got back
      BEGIN
        SELECT r.status_code, left(r.content::text, 300), r.timed_out, r.error_msg
          INTO code, body, tout, err
          FROM net._http_response r WHERE r.id = s.request_id;
      EXCEPTION WHEN others THEN
        code := NULL;
      END;
      why := CASE
        WHEN coalesce(tout, false) THEN 'the call to the Edge Function timed out'
        WHEN err IS NOT NULL       THEN 'the call to the Edge Function failed: ' || err
        WHEN code IS NULL          THEN 'no answer from the Edge Function gcal-sync'
        WHEN code = 404            THEN 'Edge Function gcal-sync not found (HTTP 404): it is not deployed'
        WHEN code = 401            THEN 'Edge Function gcal-sync refused the call (HTTP 401): turn off "Verify JWT" for it'
        ELSE format('Edge Function gcal-sync answered HTTP %s: %s', code, coalesce(body, ''))
      END;
      PERFORM gcal_sync_fail(why);
      IF NOT p_force THEN RETURN 'error: ' || why; END IF;
    END IF;
  END IF;

  IF NOT p_force AND s.next_attempt_at IS NOT NULL AND s.next_attempt_at > now() THEN
    RETURN 'waiting to retry at ' || to_char(s.next_attempt_at AT TIME ZONE 'Europe/Rome', 'HH24:MI');
  END IF;

  fp := gcal_sync_fingerprint(gcal_sync_window());
  IF NOT p_force AND fp IS NOT DISTINCT FROM s.synced_fp AND s.last_ok_at > now() - interval '6 hours' THEN
    RETURN 'in sync';
  END IF;

  SELECT net.http_post(
    url     := s.function_url,
    body    := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 55000
  ) INTO req;
  UPDATE gcal_sync_state
     SET pending = true, request_id = req, requested_at = now(), lease_token = NULL, lease_until = NULL
   WHERE id;
  RETURN 'sync requested';
END;
$$;
REVOKE ALL ON FUNCTION gcal_sync_tick(boolean) FROM PUBLIC, anon, authenticated;

-- "Sync now" from the SQL Editor: forgets the retry delay and asks for a run
CREATE OR REPLACE FUNCTION gcal_sync_now()
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  UPDATE gcal_sync_state SET fail_count = 0, next_attempt_at = NULL WHERE id;
  RETURN gcal_sync_tick(true);
END;
$$;
REVOKE ALL ON FUNCTION gcal_sync_now() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------
-- 5. Status, for the SQL Editor
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION gcal_sync_status()
RETURNS TABLE (state text, last_sync text, last_attempt text, events_expected integer, failures integer, next_retry text, last_result text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
           WHEN NOT s.enabled                                   THEN 'disabled'
           WHEN s.lease_until IS NOT NULL AND s.lease_until > now() THEN 'running'
           WHEN s.pending                                       THEN 'requested, waiting for the Edge Function'
           WHEN s.fail_count > 0                                THEN s.last_status
           WHEN s.last_ok_at IS NULL                            THEN 'never synced yet'
           WHEN s.synced_fp IS DISTINCT FROM gcal_sync_fingerprint(gcal_sync_window()) THEN 'changes waiting (next minute)'
           ELSE 'ok — in sync'
         END,
         to_char(s.last_ok_at  AT TIME ZONE 'Europe/Rome', 'DD Mon YYYY HH24:MI'),
         to_char(s.last_run_at AT TIME ZONE 'Europe/Rome', 'DD Mon YYYY HH24:MI'),
         (SELECT count(*)::int FROM gcal_desired_events(gcal_sync_window())),
         s.fail_count,
         to_char(s.next_attempt_at AT TIME ZONE 'Europe/Rome', 'DD Mon HH24:MI'),
         s.last_detail::text
    FROM gcal_sync_state s WHERE s.id;
$$;
REVOKE ALL ON FUNCTION gcal_sync_status() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------
-- 6. Cron: the clock every minute; once a day, drop this job's own run
--    log older than two days (1440 lines a day otherwise pile up)
-- ------------------------------------------------------------
DO $$
BEGIN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('mimic-gcal-sync', 'mimic-gcal-sync-cleanup');
  PERFORM cron.schedule('mimic-gcal-sync', '* * * * *', 'SELECT public.gcal_sync_tick();');
  PERFORM cron.schedule('mimic-gcal-sync-cleanup', '20 3 * * *',
    $job$DELETE FROM cron.job_run_details WHERE jobid IN (SELECT jobid FROM cron.job WHERE jobname = 'mimic-gcal-sync') AND end_time < now() - interval '2 days'$job$);
END $$;

-- ------------------------------------------------------------
-- 7. Check. Expect one row with events_expected = the approved absences from
--    60 days ago onwards; state "never synced yet" on a first install. The
--    first run is left to the cron job, within a minute: asking for it here,
--    in the same transaction that creates gcal_sync_begin(), reaches the Data
--    API before it has reloaded its schema ("gcal_sync_begin failed (HTTP 404)",
--    seen on 12/12/2026; it clears by itself at the next retry).
--    Two minutes later run again
--      SELECT * FROM gcal_sync_status();
--    and expect state "ok — in sync" with the counts in last_result.
-- ------------------------------------------------------------
NOTIFY pgrst, 'reload schema';

UPDATE gcal_sync_state SET fail_count = 0, next_attempt_at = NULL;

SELECT * FROM gcal_sync_status();
