-- 033: How many demo accounts are opened a day, and how many questions they ask.
--
-- Audit 9 (12.12.2026) asked whether anyone opens the demo, and nothing could
-- say. A demo account is erased within a day, and its AI counters with it
-- (028); Supabase does not write the Auth log to this database; and the
-- analytics start only after a visitor says yes. One row a day, with no
-- account in it, so there is nothing to forget when an account goes.
--
-- Written only by count_demo(), which the production deployment calls for a
-- demo account: /api/demo/session once the account is signed in, /api/ai/ask
-- once a question is claimed (libs/server/src/demo-count.ts). The e2e suite
-- opens demo accounts against this database from a dev server, and is not
-- counted. A count that cannot be written is a warning in Sentry, never a
-- failed demo or answer, so the code may reach production before this does:
-- until then nothing is counted.

BEGIN;

CREATE TABLE IF NOT EXISTS public.demo_days (
    day     DATE    PRIMARY KEY,
    opened  INTEGER NOT NULL DEFAULT 0 CHECK (opened >= 0),
    asked   INTEGER NOT NULL DEFAULT 0 CHECK (asked >= 0)
);

COMMENT ON TABLE public.demo_days IS
  'Demo accounts opened, and questions they asked, per day (UTC). No account in a row. Written only by count_demo() (migration 033).';

ALTER TABLE public.demo_days ENABLE ROW LEVEL SECURITY;

-- The project's default privileges give a new table in public every right for
-- anon and authenticated (AGENTS.md). Taken back; the server may read it.
REVOKE ALL ON public.demo_days FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.demo_days TO service_role;

CREATE OR REPLACE FUNCTION public.count_demo(p_what TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_day DATE := (now() AT TIME ZONE 'utc')::date;
BEGIN
    IF p_what = 'opened' THEN
        INSERT INTO public.demo_days AS d (day, opened) VALUES (v_day, 1)
        ON CONFLICT (day) DO UPDATE SET opened = d.opened + 1;
    ELSIF p_what = 'asked' THEN
        INSERT INTO public.demo_days AS d (day, asked) VALUES (v_day, 1)
        ON CONFLICT (day) DO UPDATE SET asked = d.asked + 1;
    ELSE
        RAISE EXCEPTION 'count_demo counts opened or asked, not %', p_what
            USING ERRCODE = '22023';
    END IF;
END;
$$;

COMMENT ON FUNCTION public.count_demo(TEXT) IS
  'Adds one to the day''s demo accounts opened or questions they asked (migration 033).';

-- For the server and no one else: a browser that could call this could make
-- the numbers say anything.
REVOKE ALL ON FUNCTION public.count_demo(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.count_demo(TEXT) TO service_role;

COMMIT;

-- Verify — expects RLS on, SELECT alone for service_role on the table, and
-- EXECUTE for service_role alone besides the owner:
--
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public.demo_days'::regclass;
--
--   SELECT grantee, privilege_type FROM information_schema.role_table_grants
--   WHERE table_schema = 'public' AND table_name = 'demo_days';
--
--   SELECT grantee FROM information_schema.routine_privileges
--   WHERE routine_schema = 'public' AND routine_name = 'count_demo';
--
-- And the count, inside a transaction that rolls back:
--
--   BEGIN;
--   SELECT public.count_demo('opened'); SELECT public.count_demo('asked');
--   SELECT public.count_demo('asked');
--   SELECT opened, asked FROM public.demo_days
--   WHERE day = (now() AT TIME ZONE 'utc')::date;   -- 1, 2 more than before
--   ROLLBACK;
--
-- What the demo did, a day a row:
--
--   SELECT day, opened, asked FROM public.demo_days ORDER BY day DESC LIMIT 30;
