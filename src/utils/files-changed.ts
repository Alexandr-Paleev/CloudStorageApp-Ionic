import type { QueryClient } from '@tanstack/react-query';

/**
 * Marks stale every answer that lists, counts or finds this account's files.
 *
 * One list, because each place that changes a file had its own, and none was
 * whole: a file just uploaded was not offered to "Index them" for five
 * minutes, and one deleted stayed in that count. A new query about a person's
 * files joins it here.
 */
export function filesChanged(queryClient: QueryClient, userId: string | undefined): void {
  for (const query of ['items', 'storageSize', 'smart-search', 'unindexed', 'dates-ahead']) {
    void queryClient.invalidateQueries({ queryKey: [query, userId] });
  }
}
