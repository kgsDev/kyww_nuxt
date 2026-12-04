<script setup lang="ts">
// <ResultsDataTable> – one table component for every tab on /results:
// click-to-sort headers, Excel-style column filters, paging, and CSV download of the
// filtered + sorted rows. Columns are described by `ResultsColumn` objects.
import { gradeColor } from '~/utils/resultsMapConfig';
import { toCsv, downloadCsv } from '~/utils/csv';
import type { ResultsColumn } from '~/utils/resultsColumns';

const props = withDefaults(defineProps<{
  columns: ResultsColumn[];
  rows: any[];
  rowKey: (row: any, i: number) => string | number;
  initialSort: { key: string; dir: 'asc' | 'desc' };
  csvName: string;
  pageSize?: number;                   // 0 = no paging
  flagTitle?: string;
}>(), { pageSize: 100, flagTitle: 'Notable result' });

const emit = defineEmits<{ site: [id: number]; huc: [code: string] }>();

const isNum = (c: ResultsColumn) => ['int', 'dec1', 'dec2'].includes(c.kind || '');
const right = (c: ResultsColumn) => isNum(c);

const filter = useTableFilter(() => props.rows, () => props.columns.filter(c => c.filter).map(c => ({ key: c.key, type: c.filter! })));
const sorter = useTableSort(() => filter.filtered.value, props.initialSort);

// paging
const page = ref(0);
const pages = computed(() => (props.pageSize ? Math.max(1, Math.ceil(sorter.sorted.value.length / props.pageSize)) : 1));
const visible = computed(() => (props.pageSize
  ? sorter.sorted.value.slice(page.value * props.pageSize, (page.value + 1) * props.pageSize)
  : sorter.sorted.value));
watch([() => sorter.sort.key, () => sorter.sort.dir, () => JSON.stringify(filter.filters), () => props.rows], () => { page.value = 0; });

function fmt(c: ResultsColumn, v: any) {
  if (v == null || v === '') return '–';
  switch (c.kind) {
    case 'int': return Math.round(Number(v)).toLocaleString();
    case 'dec1': return Number(v).toFixed(1);
    case 'dec2': return Number(v).toFixed(2);
    case 'date': return String(v).slice(0, 10);
    default: return String(v);
  }
}

function exportCsv() {
  const cols = props.columns.map(c => ({ key: c.key, label: c.unit ? `${c.label} (${c.unit})` : c.label }));
  downloadCsv(props.csvName, toCsv(cols, sorter.sorted.value));
}
</script>

<template>
  <div>
    <div class="mb-2 flex flex-wrap items-center gap-3 text-sm">
      <slot name="toolbar" />
      <span class="text-gray-500">
        {{ sorter.sorted.value.length.toLocaleString() }} of {{ rows.length.toLocaleString() }} rows
      </span>
      <button v-if="filter.isActive.value" type="button" class="text-blue-700 hover:underline" @click="filter.clear()">Clear filters</button>
      <button type="button" class="ml-auto rounded border border-gray-300 px-2 py-1 text-xs hover:bg-gray-50" title="Download these rows (filtered and sorted) for Excel" @click="exportCsv">
        Download CSV
      </button>
    </div>

    <div class="overflow-x-auto">
      <table class="min-w-full text-sm">
        <thead class="bg-gray-50 text-xs text-gray-600">
          <tr>
            <ResultsSortTh v-for="c in columns" :key="c.key" :k="c.sortKey || c.key" :sorter="sorter" :first="c.first || (isNum(c) || c.sortKey ? 'desc' : 'asc')" :right="right(c)">
              <span class="whitespace-nowrap">{{ c.label }}</span>
              <span v-if="c.unit" class="block font-normal text-gray-400">{{ c.unit }}</span>
            </ResultsSortTh>
          </tr>
          <tr v-if="columns.some(c => c.filter)" class="bg-white">
            <th v-for="c in columns" :key="c.key" class="px-1 pb-1 font-normal">
              <input
                v-if="c.filter === 'text'" v-model="filter.filters[c.key]" type="search"
                :placeholder="`Filter…`" :aria-label="`Filter ${c.label}`"
                class="w-full min-w-[4rem] rounded border border-gray-200 px-1 py-0.5 text-xs">
              <select
                v-else-if="c.filter === 'select'" v-model="filter.filters[c.key]" :aria-label="`Filter ${c.label}`"
                class="w-full min-w-[5rem] rounded border border-gray-200 px-1 py-0.5 text-xs">
                <option value="">All</option>
                <option v-for="o in filter.options.value[c.key]" :key="o" :value="o">{{ o }}</option>
              </select>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, i) in visible" :key="rowKey(r, i)" class="border-t border-gray-100 hover:bg-gray-50">
            <td
              v-for="c in columns" :key="c.key"
              :class="[
                'px-2 py-1',
                right(c) ? 'text-right tabular-nums' : '',
                c.muted ? 'text-gray-500' : '',
                c.flag && c.flag(r) ? 'bg-red-50 font-semibold text-red-800' : '',
              ]"
              :title="c.flag && c.flag(r) ? flagTitle : undefined"
            >
              <button v-if="c.kind === 'site'" type="button" class="text-blue-700 hover:underline" title="Show on map" @click="emit('site', r[c.key])">{{ r[c.key] }}</button>
              <button v-else-if="c.kind === 'huc' && r.huc12" type="button" class="text-left text-blue-700 hover:underline" title="Show on map" @click="emit('huc', r.huc12)">{{ r[c.key] }}</button>
              <span v-else-if="c.kind === 'grade' && r[c.key]" class="inline-block min-w-[2rem] rounded px-1 text-center font-semibold" :style="{ backgroundColor: gradeColor(String(r[c.key])[0]) }">{{ r[c.key] }}</span>
              <template v-else>{{ fmt(c, r[c.key]) }}</template>
            </td>
          </tr>
          <tr v-if="!visible.length"><td :colspan="columns.length" class="px-2 py-3 text-gray-400">No rows match.</td></tr>
        </tbody>
      </table>
    </div>

    <div v-if="pages > 1" class="mt-2 flex items-center gap-2 text-xs text-gray-600">
      <button type="button" class="rounded border border-gray-300 px-2 py-0.5 disabled:opacity-40" :disabled="page === 0" @click="page--">‹ Prev</button>
      <span>Page {{ page + 1 }} of {{ pages }}</span>
      <button type="button" class="rounded border border-gray-300 px-2 py-0.5 disabled:opacity-40" :disabled="page >= pages - 1" @click="page++">Next ›</button>
    </div>
  </div>
</template>
