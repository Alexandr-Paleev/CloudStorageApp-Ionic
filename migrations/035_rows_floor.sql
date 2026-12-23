-- 035: An account with a small storage limit still holds rows.
--
-- 034 gave an account one row per 100 KB of its storage limit, so a limit
-- under 100 KB gave it none, and the byte quota (021) was never asked: the
-- row was refused first, a 400 where the quota answers 413. No account in
-- production had such a limit (every profile held 500 MB on 23.12.2026, a
-- demo holds 10 MB), but e2e/quota.spec.ts lowers one to 1,000 bytes to race
-- two uploads at the quota, and caught it on the first run after 034. Now an
-- account holds 100 rows at least: a byte limit that small is the quota's to
-- judge. A demo's 10 MB is still 102, the Free and Pro plans' still 5,000.
--
-- CREATE OR REPLACE keeps 034's triggers and grants. service_role holds
-- EXECUTE on the function by the project's default privileges, as it does on
-- every trigger function here; a trigger function runs only as a trigger.

BEGIN;

CREATE OR REPLACE FUNCTION public.hold_account_rows()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_limit BIGINT := 5000;
    v_count BIGINT;
BEGIN
    -- FOR UPDATE, as the quota trigger's (021): a second insert for the same
    -- account waits here until the first commits, and then counts its rows.
    -- An account without a profile keeps the 5,000.
    SELECT GREATEST(100, LEAST(5000, storage_limit / 102400)) INTO v_limit
      FROM public.profiles
     WHERE id = NEW.user_id
       FOR UPDATE;
    v_limit := COALESCE(v_limit, 5000);

    EXECUTE format('SELECT count(*) FROM %I.%I WHERE user_id = $1',
                   TG_TABLE_SCHEMA, TG_TABLE_NAME)
       INTO v_count
      USING NEW.user_id;

    IF v_count >= v_limit THEN
        RAISE EXCEPTION 'This account already holds % %, the most it may', v_limit, TG_TABLE_NAME;
    END IF;
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.hold_account_rows() IS
  'Refuses a row of files or folders past the account''s limit: one per 100 KB of its storage limit, 100 at least and 5,000 at most. See migrations/034 and 035.';

COMMIT;

-- Verify — the floor in place, the triggers and grants 034 left:
--
--   SELECT prosrc LIKE '%GREATEST(100,%' AS floor FROM pg_proc
--   WHERE oid = 'public.hold_account_rows()'::regprocedure;
--
--   SELECT tgrelid::regclass, tgname FROM pg_trigger
--   WHERE tgname = 'hold_account_rows';
--
-- And the limit, inside a transaction that rolls back (1,000 bytes now hold
-- 100 folders, and a demo's 10 MB still refuses its 103rd):
--
--   BEGIN;
--   UPDATE public.profiles SET storage_limit = 1000 WHERE id = '<an account id>';
--   INSERT INTO public.folders (user_id, name)
--   SELECT '<an account id>', 'probe ' || g FROM generate_series(1, 101) g;
--   ROLLBACK;   -- the INSERT fails: 'This account already holds 100 folders'
