-- 034: An account holds so many rows and no more, and a confirm needs its claim.
--
-- The review of 23.12.2026 (H1 and M3 in its report).
--
-- 1. Rows per account. The browser writes the rows of Google Drive, Dropbox
-- and Supabase Storage files itself, and a folder's, and the quota trigger
-- (021) counts a Drive or Dropbox row as nothing: their bytes are in the
-- user's own cloud. Nothing counted the rows. A demo session, which anyone
-- gets, could insert them by the thousand, at up to 5.6 KB each (018), until
-- the database passed the Free plan's 500 MB. Now an account holds one row
-- of each table per 100 KB of its storage limit, 5,000 at most: a demo's
-- 10 MB (019) is 102, the Free plan's 500 MB and Pro's 5 GB are 5,000. The
-- largest account in production held 21 files on 23.12.2026.
--
-- 2. A confirm needs its claim. /api/cloudinary/confirm asks Cloudinary's
-- Admin API about the asset, and the Admin API allows the whole Cloudinary
-- account 500 requests an hour. A confirm for any public id under the
-- caller's own prefix asked it, signed or not; spent, every upload to
-- Cloudinary is refused until the hour turns. upload_is_claimed lets the
-- route ask first whether the account signed that path and has not settled
-- it. service_role has no grant on upload_claims (027), so it asks through
-- this function. Production takes this migration before the code that
-- calls it.

BEGIN;

-- 1. Rows per account.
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
    SELECT LEAST(5000, storage_limit / 102400) INTO v_limit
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
  'Refuses a row of files or folders past the account''s limit: one per 100 KB of its storage limit, 5,000 at most. See migrations/034.';

-- A trigger function, called by no one: the grant that matters is none.
REVOKE ALL ON FUNCTION public.hold_account_rows() FROM PUBLIC, anon, authenticated;

-- Named to run first: triggers of the same kind run in the order of their
-- names, so the row is refused before it is weighed (on_file_weighed) or
-- counted against the quota (on_file_written).
DROP TRIGGER IF EXISTS hold_account_rows ON public.files;
CREATE TRIGGER hold_account_rows
    BEFORE INSERT ON public.files
    FOR EACH ROW EXECUTE FUNCTION public.hold_account_rows();

DROP TRIGGER IF EXISTS hold_account_rows ON public.folders;
CREATE TRIGGER hold_account_rows
    BEFORE INSERT ON public.folders
    FOR EACH ROW EXECUTE FUNCTION public.hold_account_rows();

-- 2. Whether an account holds an open claim of this path.
CREATE OR REPLACE FUNCTION public.upload_is_claimed(p_user UUID, p_provider TEXT, p_path TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.upload_claims
         WHERE user_id = p_user
           AND provider = p_provider
           AND path = p_path
           AND settled_at IS NULL
    );
$$;

COMMENT ON FUNCTION public.upload_is_claimed(UUID, TEXT, TEXT) IS
  'Whether the account signed this path and has not settled it. See migrations/034.';

-- For the server and no one else, as the functions of 027.
REVOKE ALL ON FUNCTION public.upload_is_claimed(UUID, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upload_is_claimed(UUID, TEXT, TEXT) TO service_role;

COMMIT;

-- Verify — expects both triggers, EXECUTE on upload_is_claimed for
-- service_role alone besides the owner, and none on hold_account_rows:
--
--   SELECT tgrelid::regclass, tgname FROM pg_trigger
--   WHERE tgname = 'hold_account_rows';
--
--   SELECT routine_name, grantee FROM information_schema.routine_privileges
--   WHERE routine_schema = 'public'
--     AND routine_name IN ('hold_account_rows', 'upload_is_claimed');
--
-- And the limit, inside a transaction that rolls back (a demo account's
-- profile holds 10 MB, so its 103rd folder is refused):
--
--   BEGIN;
--   UPDATE public.profiles SET storage_limit = 10485760 WHERE id = '<an account id>';
--   INSERT INTO public.folders (user_id, name)
--   SELECT '<an account id>', 'probe ' || g FROM generate_series(1, 103) g;
--   ROLLBACK;   -- the INSERT fails: 'This account already holds 102 folders'
