<script setup lang="ts">
// DataExportPanel.vue
// One shared date-range picker driving one or more CSV download buttons.
//
// Public results (three buttons, one date range):
//   <DataExportPanel
//     title="Download data"
//     :buttons="[
//       { label: 'Stream chemistry', endpoint: '/api/export/public-samples', filename: 'wwky_stream',     type: 'stream' },
//       { label: 'Biological',       endpoint: '/api/export/public-samples', filename: 'wwky_biological', type: 'biological' },
//       { label: 'Habitat',          endpoint: '/api/export/public-samples', filename: 'wwky_habitat',    type: 'habitat' },
//     ]" />
//
// Scope every button to one site by adding :site-id="siteId".
//
// Admin participation report (single button, sends the caller's Directus token):
//   <DataExportPanel
//     title="Sampler participation report"
//     :buttons="[
//       { label: 'Download participation CSV', endpoint: '/api/export/participation', filename: 'wwky_participation', authRequired: true },
//     ]" />

interface ExportButton {
  label: string;
  endpoint: string;
  filename: string;
  type?: string;          // added as ?type=
  authRequired?: boolean; // attach the Directus bearer token
}

const props = withDefaults(defineProps<{
  buttons: ExportButton[];
  title?: string;
  guideLink?: string;
  siteId?: string | number;
}>(), {
  title: 'Download data',
});

const rangePreset = ref<'all' | 'ytd' | '12m' | '24m' | '90d' | 'custom'>('12m');
const customFrom = ref('');
const customTo = ref('');
const busyIndex = ref<number | null>(null); // which button is downloading
const error = ref('');

const fmt = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function computeRange(): { from: string; to: string } {
  const now = new Date();
  switch (rangePreset.value) {
    case 'ytd': return { from: fmt(new Date(now.getFullYear(), 0, 1)), to: fmt(now) };
    case '12m': { const f = new Date(now); f.setFullYear(f.getFullYear() - 1); return { from: fmt(f), to: fmt(now) }; }
    case '24m': { const f = new Date(now); f.setFullYear(f.getFullYear() - 2); return { from: fmt(f), to: fmt(now) }; }
    case '90d': { const f = new Date(now); f.setDate(f.getDate() - 90); return { from: fmt(f), to: fmt(now) }; }
    case 'custom': return { from: customFrom.value || '', to: customTo.value || '' };
    default: return { from: '', to: '' };
  }
}

async function download(btn: ExportButton, index: number) {
  error.value = '';
  busyIndex.value = index;
  try {
    const { from, to } = computeRange();
    const query: Record<string, string> = {};
    if (from) query.from = from;
    if (to) query.to = to;
    if (btn.type) query.type = btn.type;
    if (props.siteId != null) query.site = String(props.siteId);

    const headers: Record<string, string> = {};
    if (btn.authRequired) {
      const { $directus } = useNuxtApp() as any;
      const token = await $directus?.getToken?.();
      if (!token) throw new Error('You must be signed in to download this report.');
      headers.Authorization = `Bearer ${token}`;
    }

    const csv = await $fetch<string>(btn.endpoint, { query, headers, responseType: 'text' });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${btn.filename}_${from || 'all'}_${to || 'all'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
  } catch (e: any) {
    error.value = e?.data?.statusMessage || e?.statusMessage || e?.message || 'Download failed.';
  } finally {
    busyIndex.value = null;
  }
}
</script>

<template>
  <div class="border border-gray-200 rounded-lg p-4 bg-white">
    <h3 class="font-semibold mb-3">{{ title }}</h3>

    <div class="flex flex-wrap items-end gap-3">
      <div>
        <label class="block text-xs font-medium text-gray-500 mb-1">Date range</label>
        <select v-model="rangePreset"
                class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500">
          <option value="all">All time</option>
          <option value="ytd">This year</option>
          <option value="12m">Last 12 months</option>
          <option value="24m">Last 24 months</option>
          <option value="90d">Last 90 days</option>
          <option value="custom">Custom&hellip;</option>
        </select>
      </div>

      <template v-if="rangePreset === 'custom'">
        <div>
          <label class="block text-xs font-medium text-gray-500 mb-1">From</label>
          <input v-model="customFrom" type="date"
                 class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500" />
        </div>
        <div>
          <label class="block text-xs font-medium text-gray-500 mb-1">To</label>
          <input v-model="customTo" type="date"
                 class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500" />
        </div>
      </template>
    </div>

    <div class="flex flex-wrap gap-2 mt-3">
      <button v-for="(btn, i) in buttons" :key="btn.label"
              type="button"
              :disabled="busyIndex !== null"
              class="px-4 py-2 text-sm rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              @click="download(btn, i)">
        {{ busyIndex === i ? 'Preparing…' : btn.label }}
      </button>
    </div>
    <NuxtLink v-if="guideLink" :to="guideLink" target="_blank" rel="noopener"
              class="inline-flex items-center gap-1 mt-2 text-sm text-blue-600 hover:underline">
      View the data dictionary <span class="i-heroicons-arrow-top-right-on-square h-3.5 w-3.5 shrink-0"></span>
    </NuxtLink>
    <p v-if="error" class="mt-2 text-sm text-red-600">{{ error }}</p>
  </div>
</template>