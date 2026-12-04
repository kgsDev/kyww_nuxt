<script setup lang="ts">
// <ResultsCharts> – "Charts" tab on /results.
//  1. The four quality-index curves (as in the annual report) with every visit in the period
//     plotted on its curve, coloured by grade.
//  2. How many sites / watersheds got each grade, per parameter.
//  3. Scores by river basin, county or watershed for the selected parameter, coloured by grade.
import {
  CURVE_PARAMS, CHART_PLUGINS, curveChartConfig, distributionChartConfig, areaChartConfig, areaChartHeight,
} from '~/utils/resultsCharts';
import { RESULTS_PARAMS, type ResultsParam } from '~/utils/resultsMapConfig';

const props = defineProps<{ data: any; param: ResultsParam }>();

const areaKind = ref<'basins' | 'counties' | 'huc12'>('basins');
const areaParam = ref<ResultsParam>(props.param);
watch(() => props.param, p => { areaParam.value = p; });

const curveEls = ref<HTMLCanvasElement[]>([]);
const distSitesEl = ref<HTMLCanvasElement | null>(null);
const distHucsEl = ref<HTMLCanvasElement | null>(null);
const areaEl = ref<HTMLCanvasElement | null>(null);

let Chart: any = null;
const charts: any[] = [];
let areaChart: any = null;

const siteRows = computed(() => (props.data?.sites?.features || []).map((f: any) => f.properties));
const areaRows = computed(() => {
  const d = props.data; if (!d) return [];
  if (areaKind.value === 'basins') return d.basins.map((r: any) => ({ ...r, name: r.basin }));
  if (areaKind.value === 'counties') return d.counties.map((r: any) => ({ ...r, name: r.county }));
  return d.huc12.map((r: any) => ({ ...r, name: r.huc12_name || r.huc12 }));
});
const areaHeight = computed(() => areaChartHeight(areaRows.value.length));
const areaTitle = computed(() => {
  const what = { basins: 'River basins', counties: 'Counties', huc12: 'Watersheds (HUC-12)' }[areaKind.value];
  return `${what} — ${RESULTS_PARAMS.find(p => p.id === areaParam.value)!.label}`;
});

function make(el: HTMLCanvasElement | null | undefined, cfg: any) {
  if (!el || !Chart) return null;
  return new Chart(el.getContext('2d'), { ...cfg, plugins: CHART_PLUGINS });
}

function renderAll() {
  if (!Chart || !props.data) return;
  charts.splice(0).forEach(c => c.destroy());
  CURVE_PARAMS.forEach((p, i) => { const c = make(curveEls.value[i], curveChartConfig(p, props.data, { animate: true })); if (c) charts.push(c); });
  const ds = make(distSitesEl.value, distributionChartConfig(siteRows.value, 'Sites by grade', { animate: true }));
  if (ds) charts.push(ds);
  if (props.data.huc12?.length) {
    const dh = make(distHucsEl.value, distributionChartConfig(props.data.huc12, 'Watersheds (HUC-12) by grade', { animate: true }));
    if (dh) charts.push(dh);
  }
  renderArea();
}

async function renderArea() {
  areaChart?.destroy(); areaChart = null;
  await nextTick(); // canvas height depends on the number of rows
  areaChart = make(areaEl.value, areaChartConfig(areaRows.value, areaParam.value, 'name', areaTitle.value, { animate: true }));
}

onMounted(async () => {
  Chart = (await import('chart.js/auto')).default;
  renderAll();
});
onBeforeUnmount(() => { charts.forEach(c => c.destroy()); areaChart?.destroy(); });

watch(() => props.data, () => nextTick(renderAll));
watch([areaKind, areaParam], renderArea);
</script>

<template>
  <div class="space-y-8">
    <section>
      <h3 class="font-semibold text-gray-800">Results on the quality-index curves</h3>
      <p class="text-xs text-gray-500 mb-2">
        Each dot is one visit, placed on the curve that converts the measurement to a 0–100 quality index, and coloured by grade.
        Dashed lines are regulatory reference levels. Conductivity: circles = Bluegrass sites, triangles = other bioregions.
        Hover a dot for the site and date.
      </p>
      <div class="grid gap-4 lg:grid-cols-2">
        <div v-for="(p, i) in CURVE_PARAMS" :key="p" class="h-[360px] border border-gray-100 rounded p-2">
          <canvas :ref="el => { if (el) curveEls[i] = el as HTMLCanvasElement }" />
        </div>
      </div>
    </section>

    <section>
      <h3 class="font-semibold text-gray-800">Grades at a glance</h3>
      <div class="grid gap-4 lg:grid-cols-2 mt-2">
        <div class="h-[260px] border border-gray-100 rounded p-2"><canvas ref="distSitesEl" /></div>
        <div v-if="data?.huc12?.length" class="h-[260px] border border-gray-100 rounded p-2"><canvas ref="distHucsEl" /></div>
      </div>
    </section>

    <section>
      <div class="flex flex-wrap items-center gap-3">
        <h3 class="font-semibold text-gray-800">Scores by area</h3>
        <div class="inline-flex rounded-md border border-gray-300 overflow-hidden text-sm">
          <button :class="areaKind === 'basins' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="areaKind = 'basins'">Basins</button>
          <button :class="areaKind === 'counties' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="areaKind = 'counties'">Counties</button>
          <button :class="areaKind === 'huc12' ? 'bg-gray-800 text-white px-3 py-1' : 'bg-white text-gray-700 px-3 py-1'" @click="areaKind = 'huc12'">Watersheds</button>
        </div>
        <select v-model="areaParam" class="border border-gray-300 rounded px-2 py-1 text-sm">
          <option v-for="p in RESULTS_PARAMS" :key="p.id" :value="p.id">{{ p.label }}</option>
        </select>
      </div>
      <div class="mt-2 border border-gray-100 rounded p-2" :style="{ height: `${areaHeight}px` }">
        <canvas ref="areaEl" />
      </div>
    </section>
  </div>
</template>
