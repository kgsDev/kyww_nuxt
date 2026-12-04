<script setup lang="ts">
// <ResultsSortTh> – a table header cell that sorts its column when clicked.
// Usage: <ResultsSortTh k="wqi" :sorter="best" first="desc" right>WQI</ResultsSortTh>
// where `best` is the object returned by useTableSort().
const props = defineProps<{
  k: string;
  sorter: { sort: { key: string; dir: 'asc' | 'desc' }; toggle: (k: string, first?: 'asc' | 'desc') => void };
  first?: 'asc' | 'desc';
  right?: boolean;
}>();

const active = computed(() => props.sorter.sort.key === props.k);
const ariaSort = computed(() => (!active.value ? 'none' : props.sorter.sort.dir === 'asc' ? 'ascending' : 'descending'));
</script>

<template>
  <th :class="right ? 'px-2 py-1 text-right' : 'px-2 py-1 text-left'" :aria-sort="ariaSort" scope="col">
    <button
      type="button"
      :class="[
        'group inline-flex items-center gap-1 font-semibold hover:text-gray-900 focus:outline-none focus-visible:underline',
        right ? 'flex-row-reverse' : '',
        active ? 'text-gray-900' : '',
      ]"
      :title="`Sort by this column`"
      @click="sorter.toggle(k, first || 'asc')"
    >
      <span><slot /></span>
      <span v-if="active" class="text-[10px] text-gray-500" aria-hidden="true">{{ sorter.sort.dir === 'asc' ? '▲' : '▼' }}</span>
      <span v-else class="text-[10px] text-gray-300 group-hover:text-gray-400" aria-hidden="true">↕</span>
    </button>
  </th>
</template>
