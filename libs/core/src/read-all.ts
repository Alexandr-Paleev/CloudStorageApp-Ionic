/** Rows asked for at a time. PostgREST answers with at most its max-rows
 *  setting, 1000 unless the project changed it, whatever range is asked. */
const PAGE = 1000;

export type Page<T> = PromiseLike<{ data: T[] | null; error: unknown; count: number | null }>;

/**
 * Every row of a query, a page at a time.
 *
 * One answer taken as all there was leaves out whatever is past max-rows, and
 * says nothing of it: indexed files read as missing, folders as not there.
 * Each page starts after the rows that came, rather than after the rows asked
 * for, so a project with a smaller max-rows is read through all the same; the
 * count (`{ count: 'exact' }`) says when to stop, and an account of a few rows
 * is one request. The query has to be ordered, by something unique in the end:
 * pages of an unordered query can repeat and skip rows.
 */
export async function readAll<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error, count } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data?.length || count === null || rows.length >= count) return rows;
  }
}
