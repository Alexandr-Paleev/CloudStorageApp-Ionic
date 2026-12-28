import { describe, expect, it } from 'vitest';
import { folderPaths } from './folder-paths';

describe('folderPaths', () => {
  it('names a folder by its path from the top', () => {
    const paths = folderPaths([
      { id: 'a', name: 'Taxes', parent_id: null },
      { id: 'b', name: '2026', parent_id: 'a' },
      { id: 'c', name: 'March', parent_id: 'b' },
    ]);
    expect(Object.fromEntries(paths)).toEqual({
      a: 'Taxes',
      b: 'Taxes/2026',
      c: 'Taxes/2026/March',
    });
  });

  it('ends a path at a parent the rows do not hold', () => {
    const paths = folderPaths([{ id: 'b', name: '2026', parent_id: 'gone' }]);
    expect(paths.get('b')).toBe('2026');
  });

  it('cuts a loop where it closes instead of running forever', () => {
    const paths = folderPaths([
      { id: 'a', name: 'A', parent_id: 'b' },
      { id: 'b', name: 'B', parent_id: 'a' },
    ]);
    expect(paths.get('a')).toBe('B/A');
    expect(paths.get('b')).toBe('A/B');
  });
});
