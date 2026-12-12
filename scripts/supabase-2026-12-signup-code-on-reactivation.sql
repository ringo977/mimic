-- ============================================================
-- MiMic Lab Manager — registration code for whoever has no login account
-- (12/12/2026, found while revising the manual)
-- ============================================================
-- Before: a registration code was issued only when the lab_users row was
-- CREATED (supabase-2026-10-self-signup.sql). Archiving a member as alumni
-- deletes their login account; reactivating them later left the row active,
-- with no account and NO code — "Create account" could never succeed, and
-- the only way out was an INSERT by hand in the SQL Editor.
--
-- After: the rule is the state, not the event —
--   · active member without a login account  → a code exists;
--   · member with an account, or not active   → no code.
-- The trigger now runs on every insert / update of lab_users (it was
-- "UPDATE OF auth_user_id" only), so it also covers:
--   · Reactivate in Admin Panel → Users (alumni → active);
--   · an account removed by hand from the dashboard, once the link is
--     cleared (auth_user_id = NULL; from the SQL Editor that UPDATE needs
--     the trigger pause shown in supabase-2026-11-diagnose-account-links.sql);
--   · the link made by trg_link_lab_user_auth on an unrelated update, which
--     used to leave the code behind (the member card kept showing
--     "No login yet").
-- An existing code is never replaced: the one already given out stays valid.
--
-- Nothing changes in the app: the member card already shows the code when
-- there is one (Users → person, for admins and the supervisor).
--
-- Run after supabase-2026-10-self-signup.sql. Safe to run from the SQL
-- Editor; re-runnable. Tried on 12/12/2026 on a throwaway Supabase Postgres
-- + GoTrue with the whole schema loaded: archive → reactivate → new code →
-- sign-up → first login, and the cases listed above.
-- ============================================================

CREATE OR REPLACE FUNCTION public.lab_issue_signup_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.auth_user_id IS NULL AND coalesce(NEW.status, 'active') = 'active' THEN
    INSERT INTO lab_signup_codes (user_id, code)
    VALUES (NEW.id, upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)))
    ON CONFLICT (user_id) DO NOTHING;
  ELSE
    DELETE FROM lab_signup_codes WHERE user_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

-- Every insert / update, not just "UPDATE OF auth_user_id": a column-specific
-- trigger does not fire when a BEFORE trigger changes the column (the link
-- made by trg_link_lab_user_auth, the unlink made at archiving), nor when
-- only the status changes (Reactivate).
DROP TRIGGER IF EXISTS trg_lab_issue_signup_code ON lab_users;
CREATE TRIGGER trg_lab_issue_signup_code
  AFTER INSERT OR UPDATE ON lab_users
  FOR EACH ROW EXECUTE FUNCTION public.lab_issue_signup_code();

-- Bring the table in line with the rule, once.
-- 1. Codes that should no longer exist (member linked, or not active)
DELETE FROM lab_signup_codes c
USING  lab_users u
WHERE  u.id = c.user_id
AND    (u.auth_user_id IS NOT NULL OR coalesce(u.status, 'active') <> 'active');

-- 2. Active members without an account and without a code (reactivated
--    alumni). Same condition as the backfill of the self-signup script: a
--    row not linked yet whose account already exists is left alone — it
--    links itself at the next login.
INSERT INTO lab_signup_codes (user_id, code)
SELECT u.id, upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6))
FROM   lab_users u
WHERE  coalesce(u.status, 'active') = 'active'
AND    u.auth_user_id IS NULL
AND    NOT EXISTS (SELECT 1 FROM auth.users au WHERE lower(au.email) = lower(u.email))
ON CONFLICT (user_id) DO NOTHING;

-- ------------------------------------------------------------
-- Checks
-- ------------------------------------------------------------
-- expect: trigger_on_every_change = true, stray_codes = 0, active_without_account_or_code = 0
SELECT
  (SELECT (t.tgtype & 16) = 16 AND t.tgattr::text = ''
   FROM   pg_trigger t
   WHERE  t.tgname = 'trg_lab_issue_signup_code' AND NOT t.tgisinternal)                  AS trigger_on_every_change,
  (SELECT count(*) FROM lab_signup_codes c JOIN lab_users u ON u.id = c.user_id
   WHERE  u.auth_user_id IS NOT NULL OR coalesce(u.status, 'active') <> 'active')        AS stray_codes,
  (SELECT count(*) FROM lab_users u
   WHERE  coalesce(u.status, 'active') = 'active' AND u.auth_user_id IS NULL
   AND    NOT EXISTS (SELECT 1 FROM auth.users au WHERE lower(au.email) = lower(u.email))
   AND    NOT EXISTS (SELECT 1 FROM lab_signup_codes c WHERE c.user_id = u.id))          AS active_without_account_or_code;

-- members still waiting to create their account, with the code to give them
SELECT u.name, u.email, c.code, c.created_at
FROM   lab_signup_codes c JOIN lab_users u ON u.id = c.user_id
ORDER  BY u.name;
