-- 027: An upload that is signed and never confirmed is bounded, not only swept.
--
-- Since 020 the row of a Cloudinary or R2 upload, and so what the quota
-- counts, is written by `confirm`, with the size the provider reports. An
-- upload that never asks `confirm` is counted by nothing. 0017 said so, and
-- left it to the per-minute limits and to the nightly reconciliation (0018),
-- which removes such an object a day later. Neither bounds how much:
--
--   * the limits are per minute and per instance: sixty signatures a minute,
--     all day, from one account;
--   * one Cloudinary signature takes an image, a raw file and a video under
--     the same public_id: the resource type is in the address the browser
--     posts to, not in what is signed;
--   * the reconciliation removes a thousand objects a night at most, and
--     removes nothing on a night that also finds a row with no object, which
--     any account can make of its own files.
--
-- Every signature is now a claim, here. An account holds a few claims that
-- are not settled (confirmed, refused, or cleaned up) at a time, and is
-- refused the next signature until one settles or stops being able to bring
-- bytes. Before it signs, the server removes what the account's stale claims
-- left behind: a claim past its lifetime can bring no more bytes, and what it
-- brought and never confirmed goes then, rather than a day later. What an
-- account can leave uncounted is a few uploads, not a day of them. See
-- docs/decisions/0021-an-upload-is-claimed-until-it-is-confirmed.md.
--
-- Run before the code that calls these functions is deployed: the code
-- refuses to sign an upload it cannot claim. Run alone, it changes nothing
-- the app does.
--
-- Safe to run twice.

BEGIN;

-- 1. The claims.
--
-- One row per signed upload: whose, which provider, the path the object will
-- have there, when it was signed, when it stops being able to bring bytes,
-- and when it was settled. Written only by the functions below.
CREATE TABLE IF NOT EXISTS public.upload_claims (
    id          BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     UUID        NOT NULL,
    provider    TEXT        NOT NULL CHECK (provider IN ('cloudinary', 'r2')),
    path        TEXT        NOT NULL CHECK (char_length(path) BETWEEN 1 AND 1024),
    claimed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    stale_at    TIMESTAMPTZ NOT NULL,
    settled_at  TIMESTAMPTZ,
    CONSTRAINT upload_claims_stale_after_claimed CHECK (stale_at > claimed_at)
);

-- A path is signed once: the public ids are random, the R2 keys carry the
-- time. A second claim of one would be the same upload asked for again.
CREATE UNIQUE INDEX IF NOT EXISTS upload_claims_path ON public.upload_claims (provider, path);
-- What a signature counts and cleans: an account's claims that are not settled.
CREATE INDEX IF NOT EXISTS upload_claims_open ON public.upload_claims (user_id, provider)
    WHERE settled_at IS NULL;
-- What the week's cleanup reads.
CREATE INDEX IF NOT EXISTS upload_claims_settled_at ON public.upload_claims (settled_at)
    WHERE settled_at IS NOT NULL;

COMMENT ON TABLE public.upload_claims IS
  'One row per signed Cloudinary or R2 upload until it is confirmed, refused or cleaned up (migration 027). Written only by claim_upload, stale_upload_claims and settle_uploads.';

-- As 017 and 026: RLS on, no policy, and no API role may touch the table,
-- service_role included (the project's default privileges would give it
-- everything). The functions below are the only way in.
ALTER TABLE public.upload_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.upload_claims FROM PUBLIC, anon, authenticated, service_role;

-- 2. The claim.
--
-- 'ok' and the claim recorded, or 'open' and nothing recorded when the
-- account already holds p_open_limit claims of this provider that can still
-- bring bytes, with the seconds until the first of them stops being able to.
-- A claim past its stale_at is not counted: what is left of it is cleaned up
-- before the next signature (stale_upload_claims), and a cleanup that failed
-- must not hold the account's uploads.
CREATE OR REPLACE FUNCTION public.claim_upload(
    p_user        UUID,
    p_provider    TEXT,
    p_path        TEXT,
    p_open_limit  INTEGER,
    p_lifetime    INTEGER
)
RETURNS TABLE (outcome TEXT, retry_after INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_open INTEGER;
BEGIN
    -- One claim of an account at a time: two signatures asked for together
    -- must not both see the last free place.
    PERFORM pg_advisory_xact_lock(hashtext('public.claim_upload'), hashtext(p_user::text));

    SELECT count(*) INTO v_open
      FROM public.upload_claims AS c
     WHERE c.user_id = p_user
       AND c.provider = p_provider
       AND c.settled_at IS NULL
       AND c.stale_at > now();

    IF v_open >= p_open_limit THEN
        RETURN QUERY
        SELECT 'open'::text,
               GREATEST(1, ceil(extract(epoch FROM min(c.stale_at) - now())))::integer
          FROM public.upload_claims AS c
         WHERE c.user_id = p_user
           AND c.provider = p_provider
           AND c.settled_at IS NULL
           AND c.stale_at > now();
        RETURN;
    END IF;

    INSERT INTO public.upload_claims (user_id, provider, path, stale_at)
    VALUES (p_user, p_provider, p_path, now() + make_interval(secs => p_lifetime))
    ON CONFLICT (provider, path) DO NOTHING;

    -- Settled claims are kept a week, for whoever has to find out what
    -- became of an upload; open ones until they settle.
    DELETE FROM public.upload_claims
     WHERE settled_at IS NOT NULL
       AND settled_at < now() - interval '7 days';

    RETURN QUERY SELECT 'ok'::text, 0;
END;
$$;

COMMENT ON FUNCTION public.claim_upload(UUID, TEXT, TEXT, INTEGER, INTEGER) IS
  'Claims one signed upload: (''ok'', 0), or (''open'', seconds) while the account holds p_open_limit claims that can still bring bytes. See migrations/027.';

-- 3. What the stale claims left behind.
--
-- First settles every open claim whose path has a row of the account's: that
-- upload was confirmed, whatever became of the confirm's own settle, and its
-- object is never to be removed. Then lists the open claims past their
-- lifetime, oldest first, twenty at most: their objects, if any arrived, have
-- no row, and the caller removes them and settles the claims.
CREATE OR REPLACE FUNCTION public.stale_upload_claims(p_user UUID, p_provider TEXT)
RETURNS TABLE (claim_path TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    UPDATE public.upload_claims AS c
       SET settled_at = now()
      FROM public.files AS f
     WHERE c.user_id = p_user
       AND c.provider = p_provider
       AND c.settled_at IS NULL
       AND f.user_id = p_user
       AND f.storage_type = c.provider
       AND f.storage_path = c.path;

    RETURN QUERY
    SELECT c.path
      FROM public.upload_claims AS c
     WHERE c.user_id = p_user
       AND c.provider = p_provider
       AND c.settled_at IS NULL
       AND c.stale_at <= now()
     ORDER BY c.claimed_at
     LIMIT 20;
END;
$$;

COMMENT ON FUNCTION public.stale_upload_claims(UUID, TEXT) IS
  'Settles the claims whose upload has a row, and lists the account''s open claims past their lifetime, twenty at most. See migrations/027.';

-- 4. Settling: confirmed, refused, or cleaned up.
CREATE OR REPLACE FUNCTION public.settle_uploads(p_user UUID, p_provider TEXT, p_paths TEXT[])
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    UPDATE public.upload_claims
       SET settled_at = now()
     WHERE user_id = p_user
       AND provider = p_provider
       AND path = ANY (p_paths)
       AND settled_at IS NULL;
$$;

COMMENT ON FUNCTION public.settle_uploads(UUID, TEXT, TEXT[]) IS
  'Settles an account''s claims of these paths. See migrations/027.';

-- For the server and no one else, as claim_ai_call (017): a browser that
-- could call these could free its own places, or another account's.
REVOKE ALL ON FUNCTION public.claim_upload(UUID, TEXT, TEXT, INTEGER, INTEGER)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.stale_upload_claims(UUID, TEXT)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.settle_uploads(UUID, TEXT, TEXT[])
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_upload(UUID, TEXT, TEXT, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.stale_upload_claims(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.settle_uploads(UUID, TEXT, TEXT[]) TO service_role;

COMMIT;

-- Verify — expects RLS on, no grant on the table, and EXECUTE for
-- service_role alone besides the owner on all three:
--
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public.upload_claims'::regclass;
--
--   SELECT grantee, privilege_type FROM information_schema.role_table_grants
--   WHERE table_schema = 'public' AND table_name = 'upload_claims';
--
--   SELECT proname, proacl, prosecdef, proconfig FROM pg_proc
--   WHERE pronamespace = 'public'::regnamespace
--     AND proname IN ('claim_upload', 'stale_upload_claims', 'settle_uploads');
--
-- And that it claims, refuses and settles, inside a transaction that rolls back:
--
--   BEGIN;
--   SELECT * FROM public.claim_upload('00000000-0000-0000-0000-000000000001', 'cloudinary', 'users/x/a', 2, 7200); -- ok, 0
--   SELECT * FROM public.claim_upload('00000000-0000-0000-0000-000000000001', 'cloudinary', 'users/x/b', 2, 7200); -- ok, 0
--   SELECT * FROM public.claim_upload('00000000-0000-0000-0000-000000000001', 'cloudinary', 'users/x/c', 2, 7200); -- open, ~7200
--   SELECT public.settle_uploads('00000000-0000-0000-0000-000000000001', 'cloudinary', ARRAY['users/x/a']);
--   SELECT * FROM public.claim_upload('00000000-0000-0000-0000-000000000001', 'cloudinary', 'users/x/c', 2, 7200); -- ok, 0
--   SELECT * FROM public.stale_upload_claims('00000000-0000-0000-0000-000000000001', 'cloudinary'); -- none yet
--   ROLLBACK;
