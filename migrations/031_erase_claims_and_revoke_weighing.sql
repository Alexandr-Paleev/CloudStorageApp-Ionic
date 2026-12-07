-- 031: An upload's claim goes with its account, and the trigger that weighs
-- a stored file is executable by neither role a browser runs as.
--
-- Two things audit 7 found (07.12.2026). Neither let a request do what it
-- should not; both left the database saying less than the code meant.
--
--   * `upload_claims` (027) names the account by a bare id, and nothing
--     deleted its rows with the account: the erase forgets the AI counters
--     (028), not these. A settled claim goes a week later, with anyone's
--     next upload; an open one is settled only by its own account's next
--     upload, so a claim still open when the account went stayed for good,
--     with the account's id in it. A key to `auth.users` that deletes with
--     it, as `profiles` and `dropbox_connections` have, takes the claims
--     with the account whoever deletes it: the app, the demo's sweep or the
--     dashboard. Claims whose account is already gone are deleted first, or
--     the key could not be added; on 07.12 there were none, of 2.
--
--   * `weigh_stored_file` (020) kept EXECUTE for `anon` and `authenticated`.
--     020 revoked it from PUBLIC, which does not take back what the
--     project's default privileges grant those roles by name (AGENTS.md).
--     It is a trigger function, which nothing can call, and a trigger fires
--     whether or not the role that inserts may execute its function, so
--     this changes nothing a request can do. Checked on 07.12 inside a
--     transaction that rolled back: with both revoked, a browser's insert
--     of a stored file still took its size from the object.
--     `rls_auto_enable`, the one other function in public that `anon` may
--     execute, is Supabase's own, behind its `ensure_rls` event trigger, and
--     stays as it is.
--
-- No code depends on either: this runs before or after the code it ships
-- with.
--
-- Safe to run twice.

BEGIN;

-- 1. The claims of accounts that are gone, then the key.
DELETE FROM public.upload_claims AS c
 WHERE NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = c.user_id);

ALTER TABLE public.upload_claims
    DROP CONSTRAINT IF EXISTS upload_claims_user_id_fkey;
ALTER TABLE public.upload_claims
    ADD CONSTRAINT upload_claims_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE;

-- 2. The trigger function, for neither role a browser runs as.
REVOKE EXECUTE ON FUNCTION public.weigh_stored_file() FROM anon, authenticated;

COMMIT;

-- Verify — expects one key, deleting with the account ('c'), then false
-- twice:
--
--   SELECT conname, confdeltype FROM pg_constraint
--   WHERE conrelid = 'public.upload_claims'::regclass AND contype = 'f';
--
--   SELECT has_function_privilege('anon', 'public.weigh_stored_file()', 'EXECUTE'),
--          has_function_privilege('authenticated', 'public.weigh_stored_file()', 'EXECUTE');
--
-- And that a browser's insert is still weighed: 020's probe, as it stands.
-- 027's probe of claim_upload names an account that does not exist, which
-- the key now refuses: run it with a real account's id.
