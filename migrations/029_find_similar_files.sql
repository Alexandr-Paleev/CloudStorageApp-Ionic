-- 029: Which of a person's files are alike, for the answer to say so.
--
-- Two versions of one document, an old CV and a new one, say different things
-- in one kind of words. An answer read from one of them is true of that file
-- and silent about the other: measured in evals/ (2026-12-05), 7 of 18
-- answers about the two versions gave the newer CV's figure as "the CV's" and
-- never said there was another. The model cannot be made to say it every
-- time; the app can. Each source of an answer is now checked against the
-- person's other files, and a file like it is named beside the answer, cited
-- or not.
--
-- What makes two files alike is the mean of the vectors of their pieces
-- (`file_chunks`, 022): in evals/, on both embedding models, the two CVs are
-- 0.86 to 0.88 alike and two months of one electricity bill 0.95 to 0.96,
-- and no other pair of the seventeen files passes 0.73. The vector of a
-- file's description (`file_embeddings.embedding`) tells them apart less well
-- (a cover letter and a resume are more alike by it than two months of a
-- bank statement), so it is not used.
--
--   * `file_embeddings.pieces_mean` keeps that mean, one row per file, so a
--     question reads one row a file rather than every piece of the account.
--     The index (api/ai/[action].ts) writes it with the pieces; the files
--     indexed before this are filled in here, from their pieces.
--   * `similar_files(file_ids, model_name, min_similarity)` gives, for up
--     to eight files, the caller's other files at least that alike, with
--     their names and when they were added: twenty pairs at most.
--
-- Run before the code that calls similar_files is deployed. The other order
-- loses nothing but the line: the code answers without it when the call
-- fails. Files indexed between this and the deploy have no mean; running
-- this file again fills them in.
--
-- Safe to run twice.

BEGIN;

-- 1. The mean of a file's pieces. Null until the file's pieces are written by
--    a model; never compared across models, as nothing in 011 or 022 is.
ALTER TABLE public.file_embeddings
    ADD COLUMN IF NOT EXISTS pieces_mean vector(1024);

COMMENT ON COLUMN public.file_embeddings.pieces_mean IS
  'The mean of the vectors of the file''s pieces (file_chunks), by the same embedding_model: how alike two files are (similar_files). Written with the pieces. See migrations/029.';

-- 2. The files indexed before, from the pieces they have. Only a file whose
--    pieces were made by the model its row names, and only where nothing is
--    there yet, so a second run fills in what the first could not and
--    changes nothing else.
UPDATE public.file_embeddings e
   SET pieces_mean = m.mean
  FROM (
        SELECT file_id, embedding_model, avg(embedding) AS mean
          FROM public.file_chunks
         GROUP BY file_id, embedding_model
       ) m
 WHERE m.file_id = e.file_id
   AND m.embedding_model = e.embedding_model
   AND e.pieces_mean IS NULL;

-- 3. The files like each of the given ones.
--
-- Run by the caller, under the policies of both tables, as match_files (011)
-- and match_chunks (022) are: a file of another account is never compared,
-- let alone named. Eight files at most, because an answer reads eight pieces,
-- and twenty pairs, more than a line under an answer is read for. The
-- distance and the pair break a tie, so one question names the same files
-- every time.
CREATE OR REPLACE FUNCTION public.similar_files(
    file_ids       UUID[],
    model_name     TEXT,
    min_similarity REAL
)
RETURNS TABLE (
    file_id          UUID,
    similar_id       UUID,
    similar_name     TEXT,
    similar_added_at TIMESTAMPTZ,
    similarity       REAL
)
LANGUAGE sql
STABLE
SET search_path = public, extensions, pg_temp
AS $$
    SELECT a.file_id, b.file_id, f.name, f.created_at,
           (1 - (a.pieces_mean <=> b.pieces_mean))::REAL
    FROM public.file_embeddings a
    JOIN public.file_embeddings b
      ON b.file_id <> a.file_id
     AND b.embedding_model = a.embedding_model
    JOIN public.files f ON f.id = b.file_id
    WHERE a.file_id = ANY (file_ids[1:8])
      AND a.embedding_model = model_name
      AND a.pieces_mean IS NOT NULL
      AND b.pieces_mean IS NOT NULL
      AND (a.pieces_mean <=> b.pieces_mean) <= (1 - min_similarity)
    ORDER BY (a.pieces_mean <=> b.pieces_mean), a.file_id, b.file_id
    LIMIT 20
$$;

COMMENT ON FUNCTION public.similar_files(UUID[], TEXT, REAL) IS
  'The calling user''s files alike each of up to eight given ones, by the mean of their pieces. Not granted to service_role on purpose: a bypassrls caller would compare every account''s files together.';

-- As 011 and 022: for signed-in callers and no one else. Supabase grants
-- service_role EXECUTE by default, so it is named.
REVOKE ALL ON FUNCTION public.similar_files(UUID[], TEXT, REAL)
    FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.similar_files(UUID[], TEXT, REAL) TO authenticated;

COMMIT;

-- Verify — the column, how many indexed files have a mean, and who may run
-- the function (authenticated alone):
--
--   SELECT count(*) AS files, count(pieces_mean) AS with_mean
--     FROM public.file_embeddings;
--
--   SELECT proacl FROM pg_proc WHERE proname = 'similar_files';
