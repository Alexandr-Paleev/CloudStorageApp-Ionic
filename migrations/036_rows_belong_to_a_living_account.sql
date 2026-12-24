-- 036: A file or a folder belongs to an account that exists.
--
-- Audit 10 (24.12.2026). `files.user_id` and `folders.user_id` named the
-- account by a bare id. The erase deleted an account's rows and then the
-- account, and nothing refused a row written for an account that was gone.
-- Such a row could still be written: Supabase honours an access token until
-- it expires, up to an hour after its user is deleted (its docs, "User
-- Management"), and the policy on both tables asks only that the token's
-- `sub` be the row's `user_id`. With the profile gone, 035's row limit falls
-- back to 5,000 and the quota (021) lets the row through, so one such token
-- could write 5,000 files and 5,000 folders that no erase would ever reach.
-- The demo, which gives an account an hour old up when it is full, made that
-- repeatable.
--
-- A key to `auth.users` that deletes with it, as `profiles`,
-- `dropbox_connections` and `upload_claims` (031) have, refuses such a row,
-- and takes with the account a row written in the last moment of its erase,
-- after its rows were deleted and before the account was. On 24.12 no row of
-- either table named an account that was gone, of 22 files.
--
-- No code depends on it: this runs before or after the code it ships with.
--
-- Safe to run twice.

BEGIN;

ALTER TABLE public.files
    DROP CONSTRAINT IF EXISTS files_user_id_fkey;
ALTER TABLE public.files
    ADD CONSTRAINT files_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE;

ALTER TABLE public.folders
    DROP CONSTRAINT IF EXISTS folders_user_id_fkey;
ALTER TABLE public.folders
    ADD CONSTRAINT folders_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE;

COMMIT;

-- Verify — expects two keys, deleting with the account ('c'):
--
--   SELECT conrelid::regclass, conname, confdeltype FROM pg_constraint
--   WHERE conname IN ('files_user_id_fkey', 'folders_user_id_fkey');
--
-- And a token whose account is gone, inside a transaction that rolls back:
-- a row of either table is refused with 23503 (foreign_key_violation). The
-- one for folders:
--
--   BEGIN;
--   SET LOCAL role authenticated;
--   SET LOCAL request.jwt.claims =
--     '{"sub":"00000000-0000-4000-8000-000000000036","role":"authenticated"}';
--   INSERT INTO public.folders (name, user_id)
--     VALUES ('probe', '00000000-0000-4000-8000-000000000036');
--   ROLLBACK;
