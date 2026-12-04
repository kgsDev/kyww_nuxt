<script setup lang="ts">
// SiteParameterChart.vue
// Dual-axis combo chart for a single site's stream-chemistry samples.
//   <SiteParameterChart :samples="samples" :site-id="siteId" />
// Requires: npm i chart.js
//
// Per-parameter axis bounds keep minimums sensible (0 floor; pH 0-14) while
// `grace` still pads the top. An optional grade guide shades A-F zones for the
// left-axis parameter using the KYWW mapping-tool benchmarks.

const props = defineProps<{
  samples: any[];
  siteId?: string | number;
}>();

// --- Parameter registry -----------------------------------------------------
const num = (v: any): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const RAIN_INCHES: Record<string, number> = {
  '1': 0, '2': 0.1, '3': 0.5, '4': 1, '5': 1.5, '6': 1.75,
};

// min/max: hard axis bounds. min 0 everywhere (no negative readings); pH caps at 14.
type Param = {
  label: string; unit: string; color: string;
  get: (s: any) => number | null;
  min?: number; max?: number;
};

const PARAMS: Record<string, Param> = {
  temperature:  { label: 'Water Temp',            unit: '\u00B0C',   color: '#F97316', get: s => num(s.water_temperature) },
  ph:           { label: 'pH',                    unit: 'SU',        color: '#8B5CF6', min: 0, max: 14, get: s => num(s.pH) },
  do:           { label: 'Dissolved Oxygen',      unit: 'mg/L',      color: '#2563EB', min: 0,          get: s => num(s.dissolved_oxygen) },
  conductivity: { label: 'Conductivity',          unit: '\u03BCS/cm', color: '#059669', min: 0,         get: s => num(s.conductivity) },
  ecoli:        { label: 'E. coli',               unit: 'CFU/100mL', color: '#DB2777', min: 0,          get: s => num(s.bacteria_avg_ecoli_cfu) },
  rainfall:     { label: 'Est. Rainfall',         unit: 'in',        color: '#0EA5E9', min: 0,          get: s => (s.rainfall_amount != null ? RAIN_INCHES[String(s.rainfall_amount)] ?? null : null) },
  flow:         { label: 'Stream Flow (measured)', unit: 'cfs',      color: '#65A30D', min: 0,          get: s => num(s.stream_flow_measurement) },
  turbidity:    { label: 'Turbidity (visual 1-4)', unit: 'level',    color: '#0891B2', min: 0,          get: s => num(s.turbidity) },
  transparency: { label: 'Transparency Tube',     unit: 'cm',        color: '#7C3AED', min: 0,          get: s => num(s.transparency_tube_measure) },
};

const paramOptions = Object.entries(PARAMS).map(([key, p]) => ({ key, label: `${p.label} (${p.unit})` }));

type Style = 'line' | 'points' | 'bar';
const leftKey = ref<string>('temperature');
const rightKey = ref<string>('do');
const leftStyle = ref<Style>('line');
const rightStyle = ref<Style>('line');

// --- Grade guide (KYWW mapping-tool benchmarks) -----------------------------
const showGrades = ref<boolean>(false);
const bioregion = ref<'bluegrass' | 'other'>('bluegrass');

const NEG = -Infinity, POS = Infinity;
const GRADE_FILL: Record<string, string> = {
  A: 'rgba(22,163,74,0.10)',   // green
  B: 'rgba(132,204,22,0.11)',  // lime
  C: 'rgba(234,179,8,0.13)',   // yellow
  D: 'rgba(249,115,22,0.13)',  // orange
  F: 'rgba(220,38,38,0.13)',   // red
};

type Band = { from: number; to: number; grade: string };
const GRADE_DEFS: Record<string, Band[] | ((r: string) => Band[])> = {
  // Measurement ranges per grade, from the QI curves (A = QI 80-100, B = 60-80, ...).
  // Must match kyww_ph_qi / kyww_do_qi (db/kyww_results_scoring.sql) and utils/resultsGrades.ts.
  ph: [
    { from: NEG,  to: 5.0,  grade: 'F' },
    { from: 5.0,  to: 6.0,  grade: 'D' },
    { from: 6.0,  to: 6.25, grade: 'C' },
    { from: 6.25, to: 6.5,  grade: 'B' },
    { from: 6.5,  to: 8.5,  grade: 'A' },
    { from: 8.5,  to: 8.75, grade: 'B' },
    { from: 8.75, to: 9.0,  grade: 'C' },
    { from: 9.0,  to: 10.0, grade: 'D' },
    { from: 10.0, to: POS,  grade: 'F' },
  ],
  do: [
    { from: NEG, to: 3,   grade: 'F' },
    { from: 3,   to: 4,   grade: 'D' },
    { from: 4,   to: 5,   grade: 'C' },
    { from: 5,   to: 6,   grade: 'B' },
    { from: 6,   to: POS, grade: 'A' },
  ],
  ecoli: [
    { from: NEG,  to: 130,  grade: 'A' },
    { from: 130,  to: 240,  grade: 'B' },
    { from: 240,  to: 700,  grade: 'C' },
    { from: 700,  to: 2400, grade: 'D' },
    { from: 2400, to: POS,  grade: 'F' },
  ],
  conductivity: (r: string) => r === 'other'
    ? [
        { from: NEG, to: 100, grade: 'A' },
        { from: 100, to: 300, grade: 'B' },
        { from: 300, to: 500, grade: 'C' },
        { from: 500, to: 800, grade: 'D' },
        { from: 800, to: POS, grade: 'F' },
      ]
    : [
        { from: NEG, to: 300, grade: 'A' },
        { from: 300, to: 500, grade: 'B' },
        { from: 500, to: 650, grade: 'C' },
        { from: 650, to: 800, grade: 'D' },
        { from: 800, to: POS, grade: 'F' },
      ],
};

function gradeBandsFor(key: string): (Band & { color: string })[] | null {
  const def = GRADE_DEFS[key];
  if (!def) return null;
  const list = typeof def === 'function' ? def(bioregion.value) : def;
  return list.map(b => ({ ...b, color: GRADE_FILL[b.grade] }));
}

const leftHasGrades = computed(() => !!GRADE_DEFS[leftKey.value]);

// --- Date-range filter ------------------------------------------------------
const rangePreset = ref<'all' | 'ytd' | '12m' | '24m' | '90d' | 'custom'>('all');
const customFrom = ref('');
const customTo = ref('');

const rangeBounds = computed<{ from: number; to: number }>(() => {
  const now = new Date();
  switch (rangePreset.value) {
    case 'ytd': return { from: new Date(now.getFullYear(), 0, 1).getTime(), to: Infinity };
    case '12m': { const f = new Date(now); f.setFullYear(f.getFullYear() - 1); return { from: f.getTime(), to: Infinity }; }
    case '24m': { const f = new Date(now); f.setFullYear(f.getFullYear() - 2); return { from: f.getTime(), to: Infinity }; }
    case '90d': { const f = new Date(now); f.setDate(f.getDate() - 90); return { from: f.getTime(), to: Infinity }; }
    case 'custom': {
      const from = customFrom.value ? Date.parse(customFrom.value) : -Infinity;
      const to = customTo.value ? Date.parse(customTo.value) + 86_400_000 - 1 : Infinity;
      return { from, to };
    }
    default: return { from: -Infinity, to: Infinity };
  }
});

const filteredSamples = computed(() => {
  const { from, to } = rangeBounds.value;
  return (props.samples || []).filter(s => {
    const t = s?.date ? Date.parse(s.date) : NaN;
    return Number.isFinite(t) && t >= from && t <= to;
  });
});

function seriesFor(key: string): { x: number; y: number }[] {
  const p = PARAMS[key];
  if (!p) return [];
  return filteredSamples.value
    .map(s => {
      const t = s?.date ? Date.parse(s.date) : NaN;
      const y = p.get(s);
      return Number.isFinite(t) && y !== null ? { x: t, y } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a!.x - b!.x) as { x: number; y: number }[];
}

const hasAnyData = computed(() => paramOptions.some(o => seriesFor(o.key).length > 0));

// --- Chart.js wiring --------------------------------------------------------
const canvasEl = ref<HTMLCanvasElement | null>(null);
let chart: any = null;
let ChartCtor: any = null;

const whiteBg = {
  id: 'whiteBg',
  beforeDraw: (c: any) => {
    const { ctx } = c;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.restore();
  },
};

// Shades A-F grade zones on the left axis, behind the data.
const gradeBandsPlugin = {
  id: 'gradeBands',
  beforeDatasetsDraw: (chart: any, _args: any, opts: any) => {
    const bands = opts?.bands;
    const scale = chart.scales[opts?.axisId || 'yLeft'];
    if (!bands || !bands.length || !scale) return;
    const area = chart.chartArea;
    const { ctx } = chart;
    ctx.save();
    for (const b of bands) {
      const lo = b.from === NEG ? scale.min : b.from;
      const hi = b.to === POS ? scale.max : b.to;
      if (hi <= scale.min || lo >= scale.max) continue; // fully off-scale
      const yHi = scale.getPixelForValue(Math.min(hi, scale.max));
      const yLo = scale.getPixelForValue(Math.max(lo, scale.min));
      const top = Math.max(Math.min(yHi, yLo), area.top);
      const bottom = Math.min(Math.max(yHi, yLo), area.bottom);
      if (bottom - top <= 0) continue;
      ctx.fillStyle = b.color;
      ctx.fillRect(area.left, top, area.right - area.left, bottom - top);
      if (bottom - top > 12) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.grade, area.left + 4, (top + bottom) / 2);
      }
    }
    ctx.restore();
  },
};

function makeDataset(side: 'left' | 'right') {
  const key = side === 'left' ? leftKey.value : rightKey.value;
  const style = side === 'left' ? leftStyle.value : rightStyle.value;
  const p = PARAMS[key];
  const base: any = {
    label: `${p.label} (${p.unit})`,
    data: seriesFor(key),
    yAxisID: side === 'left' ? 'yLeft' : 'yRight',
    borderColor: p.color,
  };
  if (style === 'bar') {
    return { ...base, type: 'bar', backgroundColor: p.color + 'B3', borderWidth: 1, maxBarThickness: 18, order: 1 };
  }
  return {
    ...base, type: 'line', backgroundColor: p.color,
    showLine: style === 'line', spanGaps: true, tension: 0.2, borderWidth: 2,
    borderDash: side === 'right' ? [5, 4] : undefined,
    pointRadius: 4, pointHoverRadius: 6,
    pointStyle: side === 'right' ? 'rectRot' : 'circle',
    order: 2,
  };
}

function buildDatasets() {
  const ds: any[] = [makeDataset('left')];
  if (rightKey.value !== 'none') ds.push(makeDataset('right'));
  return ds.sort((a, b) => (a.type === 'bar' ? 0 : 1) - (b.type === 'bar' ? 0 : 1));
}

function buildScales() {
  const left = PARAMS[leftKey.value];
  const showRight = rightKey.value !== 'none';
  const right = showRight ? PARAMS[rightKey.value] : null;
  return {
    x: {
      type: 'linear' as const,
      title: { display: true, text: 'Date' },
      ticks: {
        callback: (v: any) => new Date(v).toLocaleDateString(undefined, { month: 'short', year: '2-digit' }),
        maxRotation: 0, autoSkip: true,
      },
    },
    yLeft: {
      type: 'linear' as const, position: 'left' as const,
      min: left.min, max: left.max, grace: '10%',
      beginAtZero: leftStyle.value === 'bar',
      title: { display: true, text: `${left.label} (${left.unit})`, color: left.color },
      ticks: { color: left.color },
    },
    yRight: {
      type: 'linear' as const, position: 'right' as const,
      display: showRight,
      min: right?.min, max: right?.max, grace: '10%',
      beginAtZero: rightStyle.value === 'bar',
      grid: { drawOnChartArea: false },
      title: right ? { display: true, text: `${right.label} (${right.unit})`, color: right.color } : { display: false },
      ticks: right ? { color: right.color } : {},
    },
  };
}

function renderChart() {
  if (!ChartCtor || !canvasEl.value) return;
  if (chart) { chart.destroy(); chart = null; }
  const bands = showGrades.value ? gradeBandsFor(leftKey.value) : null;
  chart = new ChartCtor(canvasEl.value, {
    type: 'line',
    data: { datasets: buildDatasets() },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'nearest', intersect: false },
      plugins: {
        legend: { position: 'top' },
        gradeBands: { bands, axisId: 'yLeft' },
        tooltip: {
          callbacks: {
            title: (items: any[]) =>
              items.length
                ? new Date(items[0].parsed.x).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
                : '',
          },
        },
      },
      scales: buildScales(),
    },
    plugins: [whiteBg, gradeBandsPlugin],
  });
}

onMounted(async () => {
  const mod = await import('chart.js/auto');
  ChartCtor = mod.default;
  renderChart();
});

onBeforeUnmount(() => { if (chart) { chart.destroy(); chart = null; } });

watch([leftKey, rightKey, leftStyle, rightStyle, showGrades, bioregion, filteredSamples], () => renderChart());

function swapAxes() {
  if (rightKey.value === 'none') return;
  [leftKey.value, rightKey.value] = [rightKey.value, leftKey.value];
  [leftStyle.value, rightStyle.value] = [rightStyle.value, leftStyle.value];
}

// --- Downloads (respect the active filter) ----------------------------------
function downloadPNG() {
  if (!chart) return;
  const a = document.createElement('a');
  a.href = chart.toBase64Image('image/png', 1);
  a.download = `site-${props.siteId ?? 'chart'}-${leftKey.value}-vs-${rightKey.value}.png`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
}

function downloadCSV() {
  const leftP = PARAMS[leftKey.value];
  const rightP = rightKey.value !== 'none' ? PARAMS[rightKey.value] : null;
  const rows = filteredSamples.value
    .map(s => {
      const t = s?.date ? Date.parse(s.date) : NaN;
      if (!Number.isFinite(t)) return null;
      return { t, date: new Date(t).toISOString().slice(0, 10), left: leftP.get(s), right: rightP ? rightP.get(s) : null };
    })
    .filter(Boolean)
    .sort((a: any, b: any) => a.t - b.t) as any[];

  const header = rightP
    ? ['date', `${leftP.label} (${leftP.unit})`, `${rightP.label} (${rightP.unit})`]
    : ['date', `${leftP.label} (${leftP.unit})`];
  const body = rows.map(r =>
    (rightP ? [r.date, r.left ?? '', r.right ?? ''] : [r.date, r.left ?? '']).map(c => `"${c}"`).join(','));
  const csv = [header.map(h => `"${h}"`).join(','), ...body].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `site-${props.siteId ?? 'data'}-${leftKey.value}-vs-${rightKey.value}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
}
</script>

<template>
  <div class="space-y-3">
    <!-- Row 1: axis parameters + downloads -->
    <div class="flex flex-wrap items-end gap-3">
      <div>
        <label class="block text-xs font-medium text-gray-500 mb-1">Left axis</label>
        <select v-model="leftKey" class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500">
          <option v-for="o in paramOptions" :key="'l-' + o.key" :value="o.key">{{ o.label }}</option>
        </select>
      </div>

      <button type="button" class="mb-0.5 px-2 py-2 text-gray-500 hover:text-gray-800" title="Swap axes" @click="swapAxes">
        &#8646;
      </button>

      <div>
        <label class="block text-xs font-medium text-gray-500 mb-1">Right axis</label>
        <select v-model="rightKey" class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500">
          <option value="none">None</option>
          <option v-for="o in paramOptions" :key="'r-' + o.key" :value="o.key">{{ o.label }}</option>
        </select>
      </div>

      <div class="ml-auto flex items-center gap-2">
        <button type="button" class="px-3 py-2 text-sm rounded-md border border-gray-300 hover:bg-gray-50" @click="downloadPNG">Download PNG</button>
        <button type="button" class="px-3 py-2 text-sm rounded-md border border-gray-300 hover:bg-gray-50" @click="downloadCSV">Download CSV</button>
      </div>
    </div>

    <!-- Row 2: styles + date filter + grade guide -->
    <div class="flex flex-wrap items-end gap-3">
      <div>
        <label class="block text-xs font-medium text-gray-500 mb-1">Left style</label>
        <select v-model="leftStyle" class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500">
          <option value="line">Line</option><option value="points">Points</option><option value="bar">Bar</option>
        </select>
      </div>

      <div v-if="rightKey !== 'none'">
        <label class="block text-xs font-medium text-gray-500 mb-1">Right style</label>
        <select v-model="rightStyle" class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500">
          <option value="line">Line</option><option value="points">Points</option><option value="bar">Bar</option>
        </select>
      </div>

      <div>
        <label class="block text-xs font-medium text-gray-500 mb-1">Date range</label>
        <select v-model="rangePreset" class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500">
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
          <input v-model="customFrom" type="date" class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500" />
        </div>
        <div>
          <label class="block text-xs font-medium text-gray-500 mb-1">To</label>
          <input v-model="customTo" type="date" class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500" />
        </div>
      </template>

      <label class="flex items-center gap-2 mb-1.5 text-sm text-gray-700 select-none">
        <input v-model="showGrades" type="checkbox" class="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
        <a href="https://www.kywater.org/data/interpret-your-data" target="_blank" rel="noopener noreferrer" class="text-blue-500 hover:text-blue-700">Parameter Grade</a> (left axis only)
      </label>

      <div v-if="showGrades && leftKey === 'conductivity'">
        <label class="block text-xs font-medium text-gray-500 mb-1">Bioregion</label>
        <select v-model="bioregion" class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500">
          <option value="bluegrass">Bluegrass</option>
          <option value="other">Other bioregions</option>
        </select>
      </div>
    </div>

    <div class="relative" style="height: 360px;">
      <canvas ref="canvasEl"></canvas>
    </div>

    <p v-if="showGrades && leftHasGrades" class="text-xs text-gray-500">
      Grade shading (A–F) reflects the <strong>left-axis</strong> parameter, per the <a href="https://www.kywater.org/data/interpret-your-data" target="_blank" rel="noopener noreferrer" class="text-blue-500 hover:text-blue-700">KYWW benchmarks</a>.
    </p>
    <p v-else-if="showGrades" class="text-xs text-gray-500">
      No grade benchmarks are defined for {{ PARAMS[leftKey].label }}.
    </p>

    <p v-if="!hasAnyData" class="text-center text-sm text-gray-500 py-4">
      No numeric stream data to plot for this range.
    </p>
  </div>
</template>