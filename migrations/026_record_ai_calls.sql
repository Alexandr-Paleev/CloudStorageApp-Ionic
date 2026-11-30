-- 026: What each AI call cost and how long it took (stage 4 of the AI plan).
--
-- 017 counts AI calls per day, which is what a limit needs and all it needs.
-- It cannot say what a question costs, how long one takes, or how much of
-- Workers AI's free 10,000 neurons a day the deployment has used. Workers AI
-- reports the neurons of every call in its answer, and Claude and Voyage
-- their tokens; the server now writes them down.
--
-- Two places, for two questions:
--   * `ai_calls`, one row per call: the action, the surface it came from,
--     the backend, the time of each step, the neurons and tokens, and how it
--     ended. No account, no question, no file name: the rows are about the
--     service, and they say nothing about a person. Kept for 90 days.
--   * `ai_usage.neurons`, beside 017's counters: the neurons of the day, per
--     account and for the deployment ('*'). The account's id is already
--     there (017), so what one person costs is known without anything new
--     about them being kept.
--
-- Run before the code that calls record_ai_call is deployed. The server
-- reports a missing function to Sentry as a warning and answers as before,
-- so the other order loses records, not answers.
--
-- Safe to run twice.

BEGIN;

-- 1. One row per call.
CREATE TABLE IF NOT EXISTS public.ai_calls (
    id            BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    action        TEXT        NOT NULL CHECK (action IN ('index', 'embed', 'ask')),
    surface       TEXT        NOT NULL CHECK (surface IN ('app', 'mcp')),
    backend       TEXT        NOT NULL CHECK (char_length(backend) BETWEEN 1 AND 100),
    outcome       TEXT        NOT NULL CHECK (outcome IN
                      ('ok', 'empty', 'skip', 'budget', 'refused', 'aborted', 'error')),
    total_ms      INTEGER     NOT NULL CHECK (total_ms >= 0),
    -- Milliseconds by step, such as {"embed": 41, "match": 63, "first_token": 610, "model": 2900}.
    steps         JSONB       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(steps) = 'object'),
    neurons       NUMERIC     NOT NULL DEFAULT 0 CHECK (neurons >= 0),
    input_tokens  INTEGER     NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
    output_tokens INTEGER     NOT NULL DEFAULT 0 CHECK (output_tokens >= 0)
);

CREATE INDEX IF NOT EXISTS ai_calls_at ON public.ai_calls (at);

COMMENT ON TABLE public.ai_calls IS
  'One row per AI call: action, surface, backend, milliseconds by step, neurons, tokens, outcome. Nothing about the account. Written only by record_ai_call(); kept 90 days.';

-- As 017: RLS on, no policy, and no browser may touch it. The function below
-- is the only writer.
ALTER TABLE public.ai_calls ENABLE ROW LEVEL SECURITY;
-- The project's default privileges give service_role everything on a new
-- table (checked on production, 2026-11-29); the reports only read it.
REVOKE ALL ON public.ai_calls FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.ai_calls TO service_role;

-- 2. The neurons of the day, beside the count of calls.
ALTER TABLE public.ai_usage
    ADD COLUMN IF NOT EXISTS neurons NUMERIC NOT NULL DEFAULT 0 CHECK (neurons >= 0);

-- 3. The record.
--
-- Writes the call, adds its neurons to the day's counters of the account and
-- the deployment where claim_ai_call made them (a call refused before its
-- claim has none, and adds to nothing), and drops calls older than 90 days.
-- The deployment's row before the account's, as in claim_ai_call, so the two
-- cannot deadlock.
CREATE OR REPLACE FUNCTION public.record_ai_call(
    p_user          UUID,
    p_action        TEXT,
    p_surface       TEXT,
    p_backend       TEXT,
    p_outcome       TEXT,
    p_total_ms      INTEGER,
    p_steps         JSONB,
    p_neurons       NUMERIC,
    p_input_tokens  INTEGER,
    p_output_tokens INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_day DATE := (now() AT TIME ZONE 'utc')::date;
BEGIN
    INSERT INTO public.ai_calls
        (action, surface, backend, outcome, total_ms, steps, neurons, input_tokens, output_tokens)
    VALUES
        (p_action, p_surface, p_backend, p_outcome, p_total_ms, coalesce(p_steps, '{}'::jsonb),
         coalesce(p_neurons, 0), coalesce(p_input_tokens, 0), coalesce(p_output_tokens, 0));

    IF coalesce(p_neurons, 0) > 0 THEN
        UPDATE public.ai_usage SET neurons = neurons + p_neurons
         WHERE day = v_day AND action = p_action AND subject = '*';
        UPDATE public.ai_usage SET neurons = neurons + p_neurons
         WHERE day = v_day AND action = p_action AND subject = p_user::text;
    END IF;

    DELETE FROM public.ai_calls WHERE at < now() - interval '90 days';
END;
$$;

COMMENT ON FUNCTION public.record_ai_call(UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, JSONB, NUMERIC, INTEGER, INTEGER) IS
  'Records one AI call (no account in the row) and adds its neurons to the day''s counters of the account and the deployment.';

-- For the server and no one else, as claim_ai_call: a browser that could call
-- this could write any cost against any account.
REVOKE ALL ON FUNCTION public.record_ai_call(UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, JSONB, NUMERIC, INTEGER, INTEGER)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_ai_call(UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, JSONB, NUMERIC, INTEGER, INTEGER)
    TO service_role;

COMMIT;

-- Verify — expects RLS on, SELECT alone for service_role on the table, the
-- column, and EXECUTE for service_role alone besides the owner:
--
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_calls'::regclass;
--
--   SELECT grantee, privilege_type FROM information_schema.role_table_grants
--   WHERE table_schema = 'public' AND table_name = 'ai_calls';
--
--   SELECT column_name FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'ai_usage' AND column_name = 'neurons';
--
--   SELECT proacl, prosecdef, proconfig FROM pg_proc
--   WHERE pronamespace = 'public'::regnamespace AND proname = 'record_ai_call';
--
-- And that it records and adds, inside a transaction that rolls back:
--
--   BEGIN;
--   SELECT public.claim_ai_call('00000000-0000-0000-0000-000000000001', 'ask', 5, 5);
--   SELECT public.record_ai_call('00000000-0000-0000-0000-000000000001', 'ask', 'app',
--     'workers-ai', 'ok', 3100, '{"embed": 40, "model": 2900}', 12.5, 900, 120);
--   SELECT action, outcome, total_ms, neurons FROM public.ai_calls ORDER BY id DESC LIMIT 1;
--   SELECT subject, calls, neurons FROM public.ai_usage
--    WHERE day = (now() AT TIME ZONE 'utc')::date AND action = 'ask'
--      AND subject IN ('*', '00000000-0000-0000-0000-000000000001');   -- 12.5 on both
--   ROLLBACK;
