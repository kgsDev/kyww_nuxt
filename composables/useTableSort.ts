// composables/useTableSort.ts
// Click-to-sort for small client-side tables. Nulls always sort last; strings compare
// naturally ("Site 9" before "Site 10"); numbers numerically.
export type SortDir = 'asc' | 'desc';
export interface SortState { key: string; dir: SortDir }

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function compare(a: any, b: any) {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(String(a), String(b));
}

export function useTableSort<T extends Record<string, any>>(rows: () => T[] | null | undefined, initial: SortState) {
  const sort = reactive<SortState>({ ...initial });

  const sorted = computed(() => {
    const list = [...(rows() || [])];
    const { key, dir } = sort;
    const sign = dir === 'asc' ? 1 : -1;
    return list.sort((x, y) => {
      const a = x[key], b = y[key];
      const an = a == null || a === '', bn = b == null || b === '';
      if (an || bn) return an === bn ? 0 : an ? 1 : -1; // nulls last either direction
      return sign * compare(a, b);
    });
  });

  /** Same column flips direction; a new column starts with `firstDir` (numbers usually 'desc'). */
  function toggle(key: string, firstDir: SortDir = 'asc') {
    if (sort.key === key) sort.dir = sort.dir === 'asc' ? 'desc' : 'asc';
    else { sort.key = key; sort.dir = firstDir; }
  }

  return { sort, sorted, toggle };
}
