<script setup lang="ts">
// Public, anonymized water-quality results: graded site bubbles + HUC-12 grades for any
// year / year range / date range, optionally limited to certain months, with tables matching
// the annual report and a "Save as PDF" report built from map screenshots.
import { useResultsMap, type ResultsView } from '~/composables/useResultsMap';
import { RESULTS_PARAMS, GRADE_CLASSES, gradeColor, type ResultsParam } from '~/utils/resultsMapConfig';
import { buildReportHtml, printHtml, type ReportMap } from '~/utils/resultsReport';

definePageMeta({ layout: 'info' });
useHead({ title: 'Water Quality Results | Kentucky Watershed Watch' });

const route = useRoute();
const router = useRouter();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---- Period selection (initialised from the URL so views are shareable) -------------
const { data: years } = await useFetch<number[]>('/api/results-years', { default: () => [] });
const q = route.query;
const periodMode = ref<'year' | 'range' | 'custom'>((q.mode as any) || 'year');
const year = ref<number>(Number(q.year) || years.value[0] || new Date().getFullYear());
const yearFrom = ref<number>(Number(q.yfrom) || years.value[years.value.length - 1] || year.value);
const yearTo = ref<number>(Number(q.yto) || year.value);
const dateFrom = ref<string>(String(q.from || `${year.value}-01-01`));
const dateTo = ref<string>(String(q.to || `${year.value}-12-31`));
const months = ref<number[]>(String(q.months || '').split(',').map(Number).filter(m => m >= 1 && m <= 12));
const legacy = ref(q.legacy === '1');
const minSamples = ref(Number(q.min) || 1);
const param = ref<ResultsParam>((q.param as ResultsParam) || 'wqi');
const viewMode = ref<ResultsView>((q.view as ResultsView) || 'both');

const range = computed(() => {
  if (periodMode.value === 'year') return { from: `${year.value}-01-01`, to: `${year.value}-12-31` };
  if (periodMode.value === 'range') {
    const a = Math.min(yearFrom.value, yearTo.value), b = Math.max(yearFrom.value, yearTo.value);
    return { from: `${a}-01-01`, to: `${b}-12-31` };
  }
  return { from: dateFrom.value, to: dateTo.value };
});

const periodLabel = computed(() => {
  let base = periodMode.value === 'year' ? String(year.value)
    : periodMode.value === 'range' ? `${Math.min(yearFrom.value, yearTo.value)}–${Math.max(yearFrom.value, yearTo.value)}`
    : `${dateFrom.value} to ${dateTo.value}`;
  if (months.value.length) base += ` (${[...months.value].sort((a, b) => a - b).map(m => MONTHS[m - 1]).join(', ')} only)`;
  return base;
});

const apiQuery = computed(() => ({
  ...range.value,
  months: months.value.length ? [...months.value].sort((a, b) => a - b).join(',') : undefined,
  legacy: legacy.value ? '1' : undefined,
  minSamples: minSamples.value > 1 ? String(minSamples.value) : undefined,
}));

const { data, pending, error } = await useFetch<any>('/api/results', { query: apiQuery, server: false });

// Keep the URL in sync (shareable / bookmarkable views).
watch([periodMode, year, yearFrom, yearTo, dateFrom, dateTo, months, legacy, minSamples, param, viewMode], () => {
  router.replace({ query: {
    mode: periodMode.value,
    ...(periodMode.value === 'year' ? { year: String(year.value) } : {}),
    ...(periodMode.value === 'range' ? { yfrom: String(yearFrom.value), yto: String(yearTo.value) } : {}),
    ...(periodMode.value === 'custom' ? { from: dateFrom.value, to: dateTo.value } : {}),
    ...(months.value.length ? { months: months.value.join(',') } : {}),
    ...(legacy.value ? { legacy: '1' } : {}),
    ...(minSamples.value > 1 ? { min: String(minSamples.value) } : {}),
    param: param.value, view: viewMode.value,
  } });
}, { deep: true });

function toggleMonth(m: number) {
  months.value = months.value.includes(m) ? months.value.filter(x => x !== m) : [...months.value, m];
}

// ---- Map ---------------------------------------------------------------------------
const mapEl = ref<HTMLElement | null>(null);
const resultsMap = useResultsMap();
const hasHuc = ref(false);

onMounted(async () => {
  if (!mapEl.value) return;
  await resultsMap.init(mapEl.value);
  hasHuc.value = resultsMap.hasHucLayer();
  if (!hasHuc.value) viewMode.value = 'sites';
  if (data.value) resultsMap.setData(data.value);
});
onBeforeUnmount(() => resultsMap.destroy());

watch(data, d => { if (d && resultsMap.ready.value) resultsMap.setData(d); });
watch([param, viewMode], () => resultsMap.applyTheme(param.value, viewMode.value), { immediate: true });

// ---- Tables ------------------------------------------------------------------------
const tab = ref<'best' | 'worst' | 'notable' | 'participation' | 'areas'>('best');
const tabs = [
  { id: 'best', label: 'Best 10 sites' }, { id: 'worst', label: 'Worst 10 sites' },
  { id: 'notable', label: 'Notable results' }, { id: 'participation', label: 'Participation' },
  { id: 'areas', label: 'Grades by area' },
] as const;
const areaKind = ref<'huc12' | 'basins' | 'counties'>('huc12');
const areaRows = computed(() => {
  const d = data.value; if (!d) return [];
  if (areaKind.value === 'basins') return d.basins.map((r: any) => ({ ...r, name: r.basin }));
  if (areaKind.value === 'counties') return d.counties.map((r: any) => ({ ...r, name: r.county }));
  return [...d.huc12].map((r: any) => ({ ...r, name: r.huc12_name || r.huc12 }))
    .sort((a: any, b: any) => (a.basin || '').localeCompare(b.basin || '') || a.name.localeCompare(b.name));
});

const notableBlocks = computed(() => {
  const t = data.value?.notable?.thresholds; if (!t) return [];
  return [
    { key: 'ph', title: `pH ≤ ${t.phLow} or ≥ ${t.phHigh} SU`, val: (r: any) => fmt1(r.value) },
    { key: 'do', title: `Dissolved oxygen ≤ ${t.doLow} mg/L`, val: (r: any) => `${r.frequency}× (min ${fmt1(r.min)})` },
    { key: 'cond', title: `Conductivity ≥ ${fmt0(t.condHigh)} µS/cm`, val: (r: any) => fmt0(r.value) },
    { key: 'ecoli', title: `E. coli ≥ ${fmt0(t.ecoliHigh)} MPN`, val: (r: any) => fmt0(r.value) },
  ];
});

const fmt0 = (v: any) => (v == null ? '–' : Math.round(Number(v)).toLocaleString());
const fmt1 = (v: any) => (v == null ? '–' : Number(v).toFixed(1));
const badgeStyle = (g?: string | null) => ({ backgroundColor: gradeColor(g ? g[0] : null) });

// ---- PDF report --------------------------------------------------------------------
const reportOpen = ref(false);
const reportBusy = ref(false);
const reportStatus = ref('');
const reportMaps = ref(
  [
    { key: 'sites-wqi', mode: 'sites' as ResultsView, param: 'wqi' as ResultsParam, on: true },
    ...RESULTS_PARAMS.filter(p => p.id !== 'wqi').map(p => ({ key: `huc-${p.id}`, mode: 'huc12' as ResultsView, param: p.id, on: true })),
    { key: 'huc-wqi', mode: 'huc12' as ResultsView, param: 'wqi' as ResultsParam, on: true },
    ...RESULTS_PARAMS.filter(p => p.id !== 'wqi').map(p => ({ key: `sites-${p.id}`, mode: 'sites' as ResultsView, param: p.id, on: false })),
  ],
);
const availableReportMaps = computed(() => reportMaps.value.filter(m => hasHuc.value || m.mode === 'sites'));
const paramLabel = (p: ResultsParam) => RESULTS_PARAMS.find(x => x.id === p)!.label;
const mapTitle = (m: { mode: ResultsView; param: ResultsParam }) =>
  `${m.mode === 'sites' ? 'Site' : 'Watershed (HUC-12)'} grades — ${paramLabel(m.param)}`;

async function buildReport() {
  if (!data.value) return;
  reportBusy.value = true;
  try {
    const picked = availableReportMaps.value.filter(m => m.on);
    const shots: ReportMap[] = [];
    for (const [i, m] of picked.entries()) {
      reportStatus.value = `Rendering map ${i + 1} of ${picked.length}…`;
      shots.push({
        title: `${mapTitle(m)}, ${periodLabel.value}`,
        legendTitle: `${m.mode === 'sites' ? 'Site' : 'Watershed'} grade`,
        showSize: m.mode === 'sites',
        dataUrl: await resultsMap.capture(m.param, m.mode),
      });
    }
    reportStatus.value = 'Opening print dialog — choose “Save as PDF”…';
    await printHtml(buildReportHtml(data.value, periodLabel.value, shots));
    reportOpen.value = false;
  } catch (e: any) {
    reportStatus.value = `Report failed: ${e?.message || e}`;
    return;
  } finally {
    reportBusy.value = false;
  }
  reportStatus.value = '';
}
</script>

<template>
  <div class="max-w-7xl mx-auto px-4 lg:px-8 py-6 space-y-5">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold text-gray-900">Water Quality Results</h1>
        <p class="text-sm text-gray-600">
          Grades for pH, dissolved oxygen, conductivity, <i>E. coli</i> and the Water Quality Index, by site and watershed.
        </p>
      </div>
      <button
        class="px-4 py-2 rounded-md bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 disabled:opacity-50"
        :disabled="!data || pending" @click="reportOpen = true">
        Create PDF report
      </button>
    </header>

    <!-- Controls -->
    <section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 grid gap-4 lg:grid-cols-3">
      <div class="space-y-2">
        <label class="block text-xs font-semibold uppercase text-gray-500">Time period</label>
        <div class="inline-flex rounded-md border border-gray-300 overflow-hidden text-sm">
          <button :class="periodMode === 'year' ? 'bg-blue-700 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="periodMode = 'year'">Year</button>
          <button :class="periodMode === 'range' ? 'bg-blue-700 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="periodMode = 'range'">Years</button>
          <button :class="periodMode === 'custom' ? 'bg-blue-700 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="periodMode = 'custom'">Dates</button>
        </div>
        <div v-if="periodMode === 'year'">
          <select v-model.number="year" class="border border-gray-300 rounded px-2 py-1 text-sm">
            <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
          </select>
        </div>
        <div v-else-if="periodMode === 'range'" class="flex items-center gap-2 text-sm">
          <select v-model.number="yearFrom" class="border border-gray-300 rounded px-2 py-1">
            <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
          </select>
          <span>to</span>
          <select v-model.number="yearTo" class="border border-gray-300 rounded px-2 py-1">
            <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
          </select>
        </div>
        <div v-else class="flex items-center gap-2 text-sm">
          <input v-model="dateFrom" type="date" class="border border-gray-300 rounded px-2 py-1">
          <span>to</span>
          <input v-model="dateTo" type="date" class="border border-gray-300 rounded px-2 py-1">
        </div>
      </div>

      <div class="space-y-2">
        <label class="block text-xs font-semibold uppercase text-gray-500">Months (optional)</label>
        <div class="flex flex-wrap gap-1">
          <button
            v-for="(m, i) in MONTHS" :key="m"
            :class="months.includes(i + 1)
              ? 'px-2 py-0.5 rounded text-xs border border-blue-700 bg-blue-700 text-white'
              : 'px-2 py-0.5 rounded text-xs border border-gray-300 bg-white text-gray-700'"
            @click="toggleMonth(i + 1)">{{ m }}</button>
          <button v-if="months.length" class="px-2 py-0.5 text-xs text-blue-700 underline" @click="months = []">All months</button>
        </div>
        <details class="text-xs text-gray-600">
          <summary class="cursor-pointer">Advanced</summary>
          <label class="flex items-center gap-2 mt-2">
            <input v-model="legacy" type="checkbox"> Use 2025 spreadsheet scoring (reproduces published report)
          </label>
          <label class="flex items-center gap-2 mt-1">
            Minimum scored visits to rank a site
            <input v-model.number="minSamples" type="number" min="1" max="20" class="w-14 border border-gray-300 rounded px-1">
          </label>
        </details>
      </div>

      <div class="space-y-2">
        <label class="block text-xs font-semibold uppercase text-gray-500">Map shows</label>
        <div class="flex flex-wrap gap-1">
          <button
            v-for="p in RESULTS_PARAMS" :key="p.id"
            :class="param === p.id
              ? 'px-2 py-1 rounded text-sm border border-blue-700 bg-blue-700 text-white'
              : 'px-2 py-1 rounded text-sm border border-gray-300 bg-white text-gray-700'"
            @click="param = p.id">{{ p.short }}</button>
        </div>
        <div v-if="hasHuc" class="inline-flex rounded-md border border-gray-300 overflow-hidden text-sm">
          <button :class="viewMode === 'sites' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="viewMode = 'sites'">Sites</button>
          <button :class="viewMode === 'huc12' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="viewMode = 'huc12'">Watersheds</button>
          <button :class="viewMode === 'both' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="viewMode = 'both'">Both</button>
        </div>
      </div>
    </section>

    <!-- Overview tiles -->
    <section v-if="data" class="grid grid-cols-2 md:grid-cols-6 gap-3">
      <div class="bg-white rounded-lg border border-gray-200 p-3"><div class="text-2xl font-bold">{{ fmt0(data.overview.sites) }}</div><div class="text-xs text-gray-500">sites sampled</div></div>
      <div class="bg-white rounded-lg border border-gray-200 p-3"><div class="text-2xl font-bold">{{ fmt0(data.overview.visits) }}</div><div class="text-xs text-gray-500">chemistry visits</div></div>
      <div class="bg-white rounded-lg border border-gray-200 p-3"><div class="text-2xl font-bold">{{ fmt0(data.overview.hucs) }}</div><div class="text-xs text-gray-500">watersheds graded</div></div>
      <div class="bg-white rounded-lg border border-gray-200 p-3"><div class="text-2xl font-bold">{{ fmt0(data.participation.totals.volunteers) }}</div><div class="text-xs text-gray-500">active volunteers</div></div>
      <div class="bg-white rounded-lg border border-gray-200 p-3"><div class="text-2xl font-bold">{{ fmt0(data.participation.totals.hours) }}</div><div class="text-xs text-gray-500">volunteer hours</div></div>
      <div class="bg-white rounded-lg border border-gray-200 p-3"><div class="text-2xl font-bold">{{ fmt0(data.participation.totals.miles) }}</div><div class="text-xs text-gray-500">miles driven</div></div>
    </section>

    <!-- Map -->
    <section class="relative">
      <div ref="mapEl" class="w-full h-[620px] rounded-lg border border-gray-300 overflow-hidden" />
      <div v-if="pending" class="absolute top-3 left-1/2 -translate-x-1/2 bg-white/90 rounded px-3 py-1 text-sm shadow">Loading results…</div>
      <div v-if="error || resultsMap.error.value" class="absolute top-3 left-1/2 -translate-x-1/2 bg-red-50 text-red-800 rounded px-3 py-1 text-sm shadow">
        {{ error?.statusMessage || resultsMap.error.value }}
      </div>
      <p class="mt-1 text-xs text-gray-500">
        Showing {{ periodLabel }}. Click a site or watershed for its grades.
        <template v-if="data?.overview.sitesMissingHuc">{{ data.overview.sitesMissingHuc }} site(s) fall outside the HUC-12 layer and are not in watershed grades.</template>
      </p>
    </section>

    <!-- Tables -->
    <section v-if="data" class="bg-white rounded-lg shadow-sm border border-gray-200">
      <nav class="flex flex-wrap border-b border-gray-200 text-sm">
        <button
          v-for="t in tabs" :key="t.id"
          :class="tab === t.id ? 'px-4 py-2 border-b-2 border-blue-700 text-blue-800 font-semibold' : 'px-4 py-2 text-gray-600 hover:text-gray-900'"
          @click="tab = t.id">{{ t.label }}</button>
      </nav>

      <div class="p-4 overflow-x-auto">
        <!-- Best / worst -->
        <template v-if="tab === 'best' || tab === 'worst'">
          <table class="min-w-full text-sm">
            <thead class="bg-gray-50 text-left text-xs text-gray-600">
              <tr>
                <th class="px-2 py-1">Site</th><th class="px-2 py-1">Stream</th><th class="px-2 py-1">Basin</th><th class="px-2 py-1">County</th>
                <th class="px-2 py-1 text-right">Visits</th>
                <th class="px-2 py-1 text-right">pH</th><th class="px-2 py-1 text-right">pH QI</th>
                <th class="px-2 py-1 text-right">DO</th><th class="px-2 py-1 text-right">DO QI</th>
                <th class="px-2 py-1 text-right">Cond.</th><th class="px-2 py-1 text-right">Cond. QI</th>
                <th class="px-2 py-1 text-right"><i>E. coli</i></th><th class="px-2 py-1 text-right"><i>E. coli</i> QI</th>
                <th class="px-2 py-1 text-right">WQI</th><th class="px-2 py-1">Grade</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="s in (tab === 'best' ? data.best10 : data.worst10)" :key="s.site_id" class="border-t border-gray-100">
                <td class="px-2 py-1"><NuxtLink :to="`/sites/${s.site_id}`" class="text-blue-700 hover:underline">{{ s.site_id }}</NuxtLink></td>
                <td class="px-2 py-1">{{ s.stream_name }}</td><td class="px-2 py-1">{{ s.basin }}</td><td class="px-2 py-1">{{ s.county }}</td>
                <td class="px-2 py-1 text-right">{{ s.events }}</td>
                <td class="px-2 py-1 text-right">{{ fmt1(s.ph) }}</td><td class="px-2 py-1 text-right">{{ fmt0(s.ph_qi) }}</td>
                <td class="px-2 py-1 text-right">{{ fmt1(s.do) }}</td><td class="px-2 py-1 text-right">{{ fmt0(s.do_qi) }}</td>
                <td class="px-2 py-1 text-right">{{ fmt0(s.cond) }}</td><td class="px-2 py-1 text-right">{{ fmt0(s.cond_qi) }}</td>
                <td class="px-2 py-1 text-right">{{ fmt0(s.ecoli) }}</td><td class="px-2 py-1 text-right">{{ fmt0(s.ecoli_qi) }}</td>
                <td class="px-2 py-1 text-right font-semibold">{{ fmt0(s.wqi) }}</td>
                <td class="px-2 py-1"><span class="inline-block min-w-[2rem] text-center rounded px-1 font-semibold" :style="badgeStyle(s.wqi_grade)">{{ s.wqi_grade }}</span></td>
              </tr>
            </tbody>
          </table>
          <p v-if="data.tiesAtCutoff?.[tab]" class="mt-2 text-xs text-gray-500">
            Other sites tie with the 10th-place WQI; ties are ordered by number of scored visits.
          </p>
        </template>

        <!-- Notable -->
        <div v-else-if="tab === 'notable'" class="grid gap-6 md:grid-cols-2">
          <div v-for="blk in notableBlocks" :key="blk.key">
            <h3 class="font-semibold text-gray-800 mb-1">{{ blk.title }} <span class="text-gray-400 font-normal">({{ data.notable[blk.key].length }})</span></h3>
            <table class="min-w-full text-sm">
              <tbody>
                <tr v-for="(r, i) in data.notable[blk.key]" :key="i" class="border-t border-gray-100">
                  <td class="px-2 py-1">{{ r.site_id }}</td><td class="px-2 py-1">{{ r.stream_name }}</td>
                  <td class="px-2 py-1 text-gray-500">{{ r.basin }} · {{ r.county }}</td>
                  <td class="px-2 py-1 text-gray-500">{{ r.date ? String(r.date).slice(0, 10) : '' }}</td>
                  <td class="px-2 py-1 text-right font-medium">{{ blk.val(r) }}</td>
                </tr>
                <tr v-if="!data.notable[blk.key].length"><td class="px-2 py-1 text-gray-400">None in this period.</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Participation -->
        <div v-else-if="tab === 'participation'" class="space-y-6">
          <div v-for="blk in [{ title: 'By river basin', rows: data.participation.byBasin, vol: true }, { title: 'By county', rows: data.participation.byCounty, vol: false }]" :key="blk.title">
            <h3 class="font-semibold text-gray-800 mb-1">{{ blk.title }}</h3>
            <table class="min-w-full text-sm">
              <thead class="bg-gray-50 text-left text-xs text-gray-600">
                <tr>
                  <th class="px-2 py-1">{{ blk.vol ? 'Basin' : 'County' }}</th>
                  <th v-if="blk.vol" class="px-2 py-1 text-right">Active volunteers</th>
                  <th class="px-2 py-1 text-right">Sites</th><th class="px-2 py-1 text-right">Chemistry visits</th>
                  <th class="px-2 py-1 text-right">Biological</th><th class="px-2 py-1 text-right">Habitat</th>
                  <th class="px-2 py-1 text-right">Hours</th><th class="px-2 py-1 text-right">Miles</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in blk.rows" :key="r.name" class="border-t border-gray-100">
                  <td class="px-2 py-1">{{ r.name }}</td>
                  <td v-if="blk.vol" class="px-2 py-1 text-right">{{ fmt0(r.volunteers) }}</td>
                  <td class="px-2 py-1 text-right">{{ fmt0(r.sites) }}</td><td class="px-2 py-1 text-right">{{ fmt0(r.visits) }}</td>
                  <td class="px-2 py-1 text-right">{{ fmt0(r.biological_visits) }}</td><td class="px-2 py-1 text-right">{{ fmt0(r.habitat_visits) }}</td>
                  <td class="px-2 py-1 text-right">{{ fmt0(r.hours) }}</td><td class="px-2 py-1 text-right">{{ fmt0(r.miles) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Grades by area -->
        <div v-else-if="tab === 'areas'">
          <div class="inline-flex rounded-md border border-gray-300 overflow-hidden text-sm mb-3">
            <button :class="areaKind === 'huc12' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="areaKind = 'huc12'">Watersheds</button>
            <button :class="areaKind === 'basins' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="areaKind = 'basins'">Basins</button>
            <button :class="areaKind === 'counties' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="areaKind = 'counties'">Counties</button>
          </div>
          <table class="min-w-full text-sm">
            <thead class="bg-gray-50 text-left text-xs text-gray-600">
              <tr>
                <th class="px-2 py-1">Name</th><th v-if="areaKind === 'huc12'" class="px-2 py-1">Basin</th>
                <th class="px-2 py-1 text-right">Sites</th><th class="px-2 py-1 text-right">Visits</th>
                <th v-for="p in RESULTS_PARAMS" :key="p.id" class="px-2 py-1">{{ p.short }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in areaRows" :key="r.name" class="border-t border-gray-100">
                <td class="px-2 py-1">{{ r.name }}</td><td v-if="areaKind === 'huc12'" class="px-2 py-1 text-gray-500">{{ r.basin }}</td>
                <td class="px-2 py-1 text-right">{{ r.sites }}</td><td class="px-2 py-1 text-right">{{ r.events }}</td>
                <td v-for="p in RESULTS_PARAMS" :key="p.id" class="px-2 py-1">
                  <span v-if="r[`${p.id}_grade`]" class="inline-block min-w-[2rem] text-center rounded px-1 font-semibold" :style="badgeStyle(r[`${p.id}_grade`])">{{ r[`${p.id}_grade`] }}</span>
                  <span v-else class="text-gray-300">–</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="mt-4 flex flex-wrap gap-3 text-xs text-gray-600">
          <span v-for="g in GRADE_CLASSES" :key="g.cls" class="inline-flex items-center gap-1">
            <span class="inline-block w-3 h-3 border border-gray-500" :style="{ backgroundColor: g.color }" />{{ g.label }}
          </span>
        </div>
      </div>
    </section>

    <!-- PDF dialog -->
    <div v-if="reportOpen" class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" @click.self="!reportBusy && (reportOpen = false)">
      <div class="bg-white rounded-lg shadow-xl w-full max-w-md p-5 space-y-3">
        <h2 class="text-lg font-semibold">PDF report — {{ periodLabel }}</h2>
        <p class="text-sm text-gray-600">Pick the maps to include. Tables (best/worst sites, notable results, participation, grades by area) are always included.</p>
        <div class="space-y-1 max-h-72 overflow-y-auto">
          <label v-for="m in availableReportMaps" :key="m.key" class="flex items-center gap-2 text-sm">
            <input v-model="m.on" type="checkbox" :disabled="reportBusy"> {{ mapTitle(m) }}
          </label>
        </div>
        <p v-if="reportStatus" class="text-sm text-blue-800">{{ reportStatus }}</p>
        <div class="flex justify-end gap-2">
          <button class="px-3 py-1.5 text-sm rounded border border-gray-300" :disabled="reportBusy" @click="reportOpen = false">Cancel</button>
          <button class="px-3 py-1.5 text-sm rounded bg-blue-700 text-white disabled:opacity-50" :disabled="reportBusy" @click="buildReport">
            {{ reportBusy ? 'Building…' : 'Build PDF' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
@import "https://js.arcgis.com/4.31/@arcgis/core/assets/esri/themes/light/main.css";
</style>
