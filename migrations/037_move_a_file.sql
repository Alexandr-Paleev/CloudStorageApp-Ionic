-- 037: A signed-in account may move its file to another of its folders.
--
-- 018 left it one column of `files` to change, `name`, because the app had no
-- move, and said that a move adds `folder_id`. The app has one now, for files:
-- `parent_id` stays closed, since a folder moved into itself would make a loop
-- that nothing here refuses.
--
-- What a move may write is held already. The policy on `files` asks that the
-- row be the caller's before and after, and `files_folder_is_owners` (018)
-- that the folder be the same account's. An assistant's token still writes
-- nothing (024).
--
-- Run it before the code that moves files ships: without it a move is refused
-- with 42501. The code before it does not notice.
--
-- Safe to run twice.

BEGIN;

GRANT UPDATE (folder_id) ON public.files TO authenticated;

COMMIT;

-- Verify — expects `folder_id` and `name`, and nothing else:
--
--   SELECT column_name FROM information_schema.column_privileges
--   WHERE table_schema = 'public' AND table_name = 'files'
--     AND grantee = 'authenticated' AND privilege_type = 'UPDATE'
--   ORDER BY 1;
