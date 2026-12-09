-- 032: The Storage bucket holds what an account puts in it to the account's
-- limit, row or no row, and all of it to 800 MB.
--
-- Audit 8 (09.12.2026). The quota counts rows (decision 0004), and since 020
-- the database weighs a Storage row from its object when the row is written.
-- Nothing weighed the bucket itself, and the browser signs its own uploads
-- (`createSignedUploadUrl`; 006 and 018 ask only that the path be in the
-- uploader's folder). Two ways in were open to any account, a demo account
-- among them:
--
--   * Bytes with no row. Sign any number of paths and fill them: nothing
--     counts them until the nightly reconciliation removes them a day after
--     they were written (021), or until their account is erased.
--   * Bytes put back under a row. Delete a recorded object (006 allows it)
--     and send another to its path with the same token, good for two hours:
--     the row keeps the size it was written with, and the reconciliation
--     then writes the new size into it (021), so the bytes stay.
--
-- The project's storage on Supabase's free plan is 1 GB averaged over the
-- month, for the whole organization. Over it, Supabase may answer every
-- request of the organization with 402 until the next billing cycle: the
-- app, the site and /mcp with it. About 15 GB of either, once, would do it.
--
-- A policy cannot hold this. Storage asks the policies when an upload is
-- signed, before there are bytes, and completes an upload sent with a
-- signed token as the service role, which no policy holds (supabase/storage
-- 1.100.1, the version this project runs: uploadSignedObject is registered
-- under dbSuperUser). A trigger fires whoever writes, and when it refuses,
-- Storage deletes the bytes it was sent.
--
-- So every object an account uploads (one with an owner: what the server
-- writes with the service-role key has none, and is not held) is refused:
--
--   1. When the account's folder would hold more than its storage_limit,
--      row or no row: 10 MB for a demo account (019), so all the demo
--      accounts there can be together hold 200 MB at most.
--   2. When the bucket would hold more than 800 MB, under the plan's 1 GB,
--      whatever the plans promise: Pro's limit is 5 GB, and while billing
--      runs on Stripe's test keys anyone can be on Pro. A full bucket
--      refuses uploads; the organization stays up. On a paid plan, raise it.
--
-- Under one lock, so two uploads that finish together are counted one after
-- the other: Storage completes an upload in a transaction at the database's
-- default, READ COMMITTED, where each query here sees what committed before
-- it. The refusals are 42501 with a message that does not mention
-- row-level security: Storage passes such a message on to the browser,
-- which shows it.
--
-- Nothing in the code depends on it: this runs before or after the code it
-- ships with.
--
-- Safe to run twice.

BEGIN;

CREATE OR REPLACE FUNCTION public.hold_storage_bucket()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_ceiling CONSTANT BIGINT := 800 * 1024 * 1024;
    v_size BIGINT := coalesce((NEW.metadata ->> 'size')::bigint, 0);
    v_limit BIGINT;
BEGIN
    IF NEW.bucket_id <> 'files' OR NEW.owner_id IS NULL THEN
        RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('public.hold_storage_bucket'));

    SELECT p.storage_limit INTO v_limit
      FROM public.profiles AS p
     WHERE p.id::text = NEW.owner_id;

    -- When an upload is signed its size is not known yet: an account already
    -- past its limit is refused then, before it sends anything.
    IF v_size + (SELECT coalesce(sum((o.metadata ->> 'size')::bigint), 0)
                   FROM storage.objects AS o
                  WHERE o.bucket_id = 'files'
                    AND o.name LIKE NEW.owner_id || '/%'
                    AND o.name <> NEW.name) > coalesce(v_limit, 0) THEN
        RAISE EXCEPTION 'Storage limit exceeded: this account has no room for this file'
            USING ERRCODE = '42501';
    END IF;

    IF v_size + (SELECT coalesce(sum((o.metadata ->> 'size')::bigint), 0)
                   FROM storage.objects AS o
                  WHERE o.bucket_id = 'files'
                    AND o.name <> NEW.name) > v_ceiling THEN
        RAISE EXCEPTION 'Storage is full: no file can be added until some are removed'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

-- A trigger fires whether or not the role that writes may execute its
-- function (031), so no role a browser runs as is given it.
REVOKE ALL ON FUNCTION public.hold_storage_bucket() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS hold_storage_bucket ON storage.objects;
CREATE TRIGGER hold_storage_bucket
    BEFORE INSERT ON storage.objects
    FOR EACH ROW EXECUTE FUNCTION public.hold_storage_bucket();

COMMIT;

-- Verify — expects one row, the trigger, enabled ('O'):
--
--   SELECT tgname, tgenabled FROM pg_trigger
--   WHERE tgrelid = 'storage.objects'::regclass
--     AND tgname = 'hold_storage_bucket';
--
-- And that it bites, inside a transaction that rolls back (it holds every
-- upload's lock until then, so run it as one request). As the service role,
-- which is how Storage completes a token upload, one object of 900 MB in
-- someone's folder: expect 42501, the account's limit or the ceiling:
--
--   BEGIN;
--   SET LOCAL ROLE service_role;
--   INSERT INTO storage.objects (bucket_id, name, owner_id, metadata)
--     VALUES ('files', '<account>/probe', '<account>', '{"size": 943718400}');
--   ROLLBACK;
