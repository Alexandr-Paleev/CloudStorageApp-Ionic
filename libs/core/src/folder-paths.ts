/**
 * Every folder's path by its id, "Taxes/2026", from the rows as the database
 * returns them. A parent the rows do not hold ends the path where it is, and
 * a loop, which the schema does not forbid, is cut where it closes.
 */
export function folderPaths(
  rows: readonly { id: string; name: string; parent_id: string | null }[]
): Map<string, string> {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const paths = new Map<string, string>();
  for (const row of rows) {
    const names: string[] = [];
    const seen = new Set<string>();
    let at: typeof row | undefined = row;
    while (at && !seen.has(at.id)) {
      seen.add(at.id);
      names.unshift(at.name);
      at = at.parent_id ? byId.get(at.parent_id) : undefined;
    }
    paths.set(row.id, names.join('/'));
  }
  return paths;
}
