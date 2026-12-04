// composables/useTableFilter.ts
// Excel-style column filters for client-side tables.
//  'text'   – case-insensitive "contains" (site number, stream name …)
//  'select' – exact match, choices built from the values present (basin, county, grade …)
export interface FilterField { key: string; type: 'text' | 'select' }

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const GRADE_ORDER = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F'];
const sortOptions = (vals: string[]) => (vals.every(v => GRADE_ORDER.includes(v))
  ? vals.sort((a, b) => GRADE_ORDER.indexOf(a) - GRADE_ORDER.indexOf(b))
  : vals.sort(collator.compare));

export function useTableFilter<T extends Record<string, any>>(rows: () => T[] | null | undefined, fields: () => FilterField[]) {
  const filters = reactive<Record<string, string>>({});

  const options = computed(() => {
    const out: Record<string, string[]> = {};
    for (const f of fields()) {
      if (f.type !== 'select') continue;
      const vals = new Set<string>();
      for (const r of rows() || []) { const v = r[f.key]; if (v != null && v !== '') vals.add(String(v)); }
      out[f.key] = sortOptions([...vals]);
    }
    return out;
  });

  const filtered = computed(() => {
    const list = rows() || [];
    const active = fields().filter(f => filters[f.key]);
    if (!active.length) return list;
    return list.filter(r => active.every(f => {
      const q = filters[f.key]; const v = r[f.key];
      if (f.type === 'select') return String(v ?? '') === q;
      return String(v ?? '').toLowerCase().includes(q.trim().toLowerCase());
    }));
  });

  const isActive = computed(() => fields().some(f => filters[f.key]));
  function clear() { for (const k of Object.keys(filters)) filters[k] = ''; }

  return { filters, options, filtered, isActive, clear };
}
