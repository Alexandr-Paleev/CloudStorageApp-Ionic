-- 028: The day's AI counters are kept ninety days, and go with the account.
--
-- `ai_usage` (017) counts the AI calls of each day per account, under the
-- account's id, and 017 said "nothing clears them": a deleted account's id
-- stayed in them for good, and every account's for as long as the table
-- lives. 026 keeps `ai_calls` ninety days and puts no account in it; the
-- counters now follow the same ninety days, and an erase forgets the account
-- in them at once.
--
--   * `record_ai_call` (026), which runs with every AI call, also drops the
--     counters older than ninety days. The day's limits read today's rows
--     only, so nothing older is needed for them.
--   * `forget_ai_usage(user)` deletes one account's counters. The erase
--     (libs/server/src/account-erase.ts) calls it, for a deletion from the
--     app and for the demo's sweep alike.
--
-- Run before the code that calls forget_ai_usage is deployed: the erase
-- reports a missing function as a warning and deletes the account anyway,
-- so the other order leaves counters behind, not accounts.
--
-- Safe to run twice.

BEGIN;

COMMENT ON TABLE public.ai_usage IS
  'AI calls per day (UTC), per account and for the whole deployment (subject ''*''). Written only by claim_ai_call() and record_ai_call(); kept 90 days, and an account''s rows deleted with it (forget_ai_usage). See migrations/028.';

-- 1. The record, as 026 wrote it, and the counters older than ninety days
--    dropped with the calls.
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
    -- The day is the first column of the key, so this reads the old days alone.
    DELETE FROM public.ai_usage WHERE day < v_day - 90;
END;
$$;

COMMENT ON FUNCTION public.record_ai_call(UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, JSONB, NUMERIC, INTEGER, INTEGER) IS
  'Records one AI call (no account in the row), adds its neurons to the day''s counters of the account and the deployment, and drops calls and counters older than 90 days.';

-- 026's grants stand: CREATE OR REPLACE keeps them. Said again, so that this
-- file alone says who may call it.
REVOKE ALL ON FUNCTION public.record_ai_call(UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, JSONB, NUMERIC, INTEGER, INTEGER)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_ai_call(UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, JSONB, NUMERIC, INTEGER, INTEGER)
    TO service_role;

-- 2. An account's counters, forgotten with it.
CREATE OR REPLACE FUNCTION public.forget_ai_usage(p_user UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    DELETE FROM public.ai_usage WHERE subject = p_user::text;
$$;

COMMENT ON FUNCTION public.forget_ai_usage(UUID) IS
  'Deletes one account''s AI counters, as its erase does. See migrations/028.';

-- For the server and no one else: a browser that could call this could reset
-- its own day's limits.
REVOKE ALL ON FUNCTION public.forget_ai_usage(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.forget_ai_usage(UUID) TO service_role;

COMMIT;

-- Verify — expects EXECUTE for service_role alone besides the owner on both:
--
--   SELECT proname, proacl, prosecdef, proconfig FROM pg_proc
--   WHERE pronamespace = 'public'::regnamespace
--     AND proname IN ('record_ai_call', 'forget_ai_usage');
--
-- And that it forgets, inside a transaction that rolls back:
--
--   BEGIN;
--   SELECT public.claim_ai_call('00000000-0000-0000-0000-000000000001', 'ask', 5, 5);
--   SELECT count(*) FROM public.ai_usage WHERE subject = '00000000-0000-0000-0000-000000000001'; -- 1
--   SELECT public.forget_ai_usage('00000000-0000-0000-0000-000000000001');
--   SELECT count(*) FROM public.ai_usage WHERE subject = '00000000-0000-0000-0000-000000000001'; -- 0
--   ROLLBACK;
