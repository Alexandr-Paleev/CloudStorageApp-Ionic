-- 030: The files alike, counted per file, not per answer.
--
-- 029's similar_files returned the twenty most alike pairs of all the files
-- it was given. On production, asked about a CV in an account with six of
-- them, those twenty were taken by the pairs between the other five, a copy
-- of one at 1.0 and every pair twice, once from each side, and the newest CV,
-- the one the answer cited, had none: the page said nothing about it. The
-- limit is now the nearest five for each file, so every file given gets its
-- own, whatever the others have.
--
-- The same name, arguments and columns: the code that calls it is unchanged,
-- and either order of deploy is safe.
--
-- Safe to run twice.

BEGIN;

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
    SELECT alike.file_id, alike.similar_id, alike.similar_name,
           alike.similar_added_at, alike.similarity
    FROM (
        SELECT a.file_id,
               b.file_id AS similar_id,
               f.name AS similar_name,
               f.created_at AS similar_added_at,
               (1 - (a.pieces_mean <=> b.pieces_mean))::REAL AS similarity,
               row_number() OVER (
                   PARTITION BY a.file_id
                   ORDER BY (a.pieces_mean <=> b.pieces_mean), b.file_id
               ) AS place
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
    ) alike
    -- Five for each of at most eight files: forty rows at most.
    WHERE alike.place <= 5
    ORDER BY alike.file_id, alike.similarity DESC, alike.similar_id
$$;

COMMENT ON FUNCTION public.similar_files(UUID[], TEXT, REAL) IS
  'The calling user''s files alike each of up to eight given ones, the nearest five for each, by the mean of their pieces. Not granted to service_role on purpose: a bypassrls caller would compare every account''s files together.';

-- CREATE OR REPLACE keeps 029's grants; said again so this file stands alone.
REVOKE ALL ON FUNCTION public.similar_files(UUID[], TEXT, REAL)
    FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.similar_files(UUID[], TEXT, REAL) TO authenticated;

COMMIT;

-- Verify — each file given has its own pairs (up to five), and who may run it:
--
--   SELECT proacl FROM pg_proc WHERE proname = 'similar_files';
