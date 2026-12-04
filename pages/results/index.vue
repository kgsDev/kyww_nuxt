<script setup lang="ts">
// Public, anonymized water-quality results: graded site bubbles + HUC-12 grades for any
// year / year range / date range, optionally limited to certain months, with tables matching
// the annual report and a "Save as PDF" report built from map screenshots.
import { useResultsMap, type ResultsView } from '~/composables/useResultsMap';
import { RESULTS_PARAMS, GRADE_CLASSES, gradeColor, type ResultsParam } from '~/utils/resultsMapConfig';
import { buildReportHtml, printHtml, type ReportMap } from '~/utils/resultsReport';
import { renderReportCharts, visitsOf } from '~/utils/resultsCharts';
import { gradeOf } from '~/utils/resultsGrades';
import {
  siteSummaryColumns, eventColumns, participationColumns, areaColumns, isNotableVisit,
} from '~/utils/resultsColumns';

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
  minSamples: minSamples.value > 1 ? String(minSamples.value) : undefined,
}));

const { data, pending, error } = await useFetch<any>('/api/results', { query: apiQuery, server: false });

// Keep the URL in sync (shareable / bookmarkable views).
watch([periodMode, year, yearFrom, yearTo, dateFrom, dateTo, months, minSamples, param, viewMode], () => {
  router.replace({ query: {
    mode: periodMode.value,
    ...(periodMode.value === 'year' ? { year: String(year.value) } : {}),
    ...(periodMode.value === 'range' ? { yfrom: String(yearFrom.value), yto: String(yearTo.value) } : {}),
    ...(periodMode.value === 'custom' ? { from: dateFrom.value, to: dateTo.value } : {}),
    ...(months.value.length ? { months: months.value.join(',') } : {}),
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
type Tab = 'sites' | 'events' | 'participation' | 'areas' | 'charts';
const tab = ref<Tab>('sites');
const tabs: { id: Tab; label: string }[] = [
  { id: 'sites', label: 'Site summaries' }, { id: 'events', label: 'Site event results' },
  { id: 'participation', label: 'Participation' }, { id: 'areas', label: 'Grades by area' },
  { id: 'charts', label: 'Charts' },
];
const periodSlug = computed(() => periodLabel.value.replace(/[^0-9A-Za-z]+/g, '-').replace(/^-|-$/g, ''));

// Site summaries: every site, averages for the period, ranked by WQI.
const siteRows = computed(() => {
  const list = (data.value?.sites?.features || []).map((f: any) => ({ ...f.properties }));
  [...list].filter((r: any) => r.wqi != null)
    .sort((a: any, b: any) => b.wqi - a.wqi || b.wqi_n - a.wqi_n)
    .forEach((r: any, i: number) => { r.rank = i + 1; });
  return list;
});

// Site event results: every visit, with the site's stream/basin/county joined in.
const thresholds = computed(() => data.value?.notable?.thresholds);
const notableOnly = ref(false);
const eventRows = computed(() => {
  const sites = new Map(siteRows.value.map((s: any) => [s.site_id, s]));
  const rows = visitsOf(data.value).map((v: any) => {
    const s: any = sites.get(v.site_id) || {};
    return { ...v, stream_name: s.stream_name, basin: s.basin, county: s.county, wqi_grade: gradeOf(v.wqi) };
  });
  return notableOnly.value && thresholds.value ? rows.filter((r: any) => isNotableVisit(r, thresholds.value)) : rows;
});

const areaKind = ref<'huc12' | 'basins' | 'counties'>('huc12');
const areaRows = computed(() => {
  const d = data.value; if (!d) return [];
  if (areaKind.value === 'basins') return d.basins.map((r: any) => ({ ...r, name: r.basin }));
  if (areaKind.value === 'counties') return d.counties.map((r: any) => ({ ...r, name: r.county }));
  return d.huc12.map((r: any) => ({ ...r, name: r.huc12_name || r.huc12 }));
});

// Clicking a site ID or watershed name zooms the map to it and opens its popup.
async function showSite(id: number) {
  if (viewMode.value === 'huc12') viewMode.value = 'both';
  mapEl.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await resultsMap.zoomToSite(id);
}
async function showHuc(code: string) {
  if (viewMode.value === 'sites') viewMode.value = 'both';
  mapEl.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await resultsMap.zoomToHuc(code);
}

const fmt0 = (v: any) => (v == null ? '–' : Math.round(Number(v)).toLocaleString());

// Column sets (stable objects so the tables don't rebuild on every render).
const siteCols = siteSummaryColumns();
const eventCols = computed(() => (thresholds.value ? eventColumns(thresholds.value) : []));
const basinPartCols = participationColumns('Basin', true);
const countyPartCols = participationColumns('County', false);
const areaCols = computed(() => areaColumns(areaKind.value));

// ---- PDF report --------------------------------------------------------------------
const reportOpen = ref(false);
const reportBusy = ref(false);
const reportStatus = ref('');
const reportIncludeCharts = ref(true);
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
    let charts;
    if (reportIncludeCharts.value) {
      reportStatus.value = 'Rendering charts…';
      charts = await renderReportCharts(data.value);
    }
    reportStatus.value = 'Opening print dialog — choose “Save as PDF”…';
    await printHtml(buildReportHtml(data.value, periodLabel.value, shots, charts));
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
          <NuxtLink to="/results/help" class="ml-1 text-blue-700 hover:underline whitespace-nowrap" target="_blank">How to read these results →</NuxtLink>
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

      <div class="p-4">
        <!-- Site summaries -->
        <template v-if="tab === 'sites'">
          <p class="mb-2 text-xs text-gray-500">
            One row per site: the average of every visit in {{ periodLabel }}. Each QI is the mean of the visit QIs, not the QI of the mean value.
            Sort by any column (e.g. WQI for best/worst); filter with the boxes under the headers; click a site number to show it on the map.
          </p>
          <ResultsDataTable
            :columns="siteCols" :rows="siteRows" :row-key="r => r.site_id"
            :initial-sort="{ key: 'wqi', dir: 'desc' }" :csv-name="`kyww-site-summaries-${periodSlug}`"
            @site="showSite" />
        </template>

        <!-- Site event results -->
        <template v-else-if="tab === 'events'">
          <p class="mb-2 text-xs text-gray-500">
            Every visit in {{ periodLabel }}. Values that meet a notable-result threshold are highlighted
            (pH ≤ {{ thresholds.phLow }} or ≥ {{ thresholds.phHigh }}, DO ≤ {{ thresholds.doLow }} mg/L,
            conductivity ≥ {{ fmt0(thresholds.condHigh) }} µS/cm, <i>E. coli</i> ≥ {{ fmt0(thresholds.ecoliHigh) }}).
            A dash means not measured.
          </p>
          <ResultsDataTable
            :columns="eventCols" :rows="eventRows" :row-key="(r, i) => `${r.site_id}-${r.date}-${i}`"
            :initial-sort="{ key: 'date', dir: 'desc' }" :csv-name="`kyww-site-event-results-${periodSlug}`"
            flag-title="Meets a notable-result threshold" @site="showSite">
            <template #toolbar>
              <label class="inline-flex items-center gap-1">
                <input v-model="notableOnly" type="checkbox"> Notable results only
              </label>
            </template>
          </ResultsDataTable>
        </template>

        <!-- Participation -->
        <div v-else-if="tab === 'participation'" class="space-y-8">
          <div>
            <h3 class="font-semibold text-gray-800 mb-1">By river basin</h3>
            <ResultsDataTable
              :columns="basinPartCols" :rows="data.participation.byBasin" :row-key="r => r.name"
              :initial-sort="{ key: 'name', dir: 'asc' }" :csv-name="`kyww-participation-basins-${periodSlug}`" :page-size="0" />
          </div>
          <div>
            <h3 class="font-semibold text-gray-800 mb-1">By county</h3>
            <ResultsDataTable
              :columns="countyPartCols" :rows="data.participation.byCounty" :row-key="r => r.name"
              :initial-sort="{ key: 'name', dir: 'asc' }" :csv-name="`kyww-participation-counties-${periodSlug}`" :page-size="0" />
          </div>
          <p class="text-xs text-gray-500">
            Totals: {{ fmt0(data.participation.totals.volunteers) }} active volunteers, {{ fmt0(data.participation.totals.hours) }} volunteer hours,
            {{ fmt0(data.participation.totals.miles) }} miles driven (chemistry, biological and habitat visits combined).
          </p>
        </div>

        <!-- Grades by area -->
        <div v-else-if="tab === 'areas'">
          <div class="inline-flex rounded-md border border-gray-300 overflow-hidden text-sm mb-3">
            <button :class="areaKind === 'huc12' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="areaKind = 'huc12'">Watersheds</button>
            <button :class="areaKind === 'basins' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="areaKind = 'basins'">Basins</button>
            <button :class="areaKind === 'counties' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="areaKind = 'counties'">Counties</button>
          </div>
          <ResultsDataTable
            :key="areaKind"
            :columns="areaCols" :rows="areaRows" :row-key="r => r.huc12 || r.name"
            :initial-sort="{ key: 'name', dir: 'asc' }" :csv-name="`kyww-grades-${areaKind}-${periodSlug}`" :page-size="0"
            @huc="showHuc" />
        </div>

        <!-- Charts -->
        <ResultsCharts v-else-if="tab === 'charts'" :data="data" :param="param" />

        <div v-if="tab !== 'charts' && tab !== 'participation'" class="mt-4 flex flex-wrap gap-3 text-xs text-gray-600">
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
        <p class="text-sm text-gray-600">Pick the maps to include. Tables (best/worst sites, notable results, participation, grades by area) are always included. Pages are landscape.</p>
        <div class="space-y-1 max-h-72 overflow-y-auto">
          <label v-for="m in availableReportMaps" :key="m.key" class="flex items-center gap-2 text-sm">
            <input v-model="m.on" type="checkbox" :disabled="reportBusy"> {{ mapTitle(m) }}
          </label>
        </div>
        <label class="flex items-center gap-2 text-sm border-t border-gray-200 pt-2">
          <input v-model="reportIncludeCharts" type="checkbox" :disabled="reportBusy"> Include charts (quality-index curves, grade summaries, basin WQI)
        </label>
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
