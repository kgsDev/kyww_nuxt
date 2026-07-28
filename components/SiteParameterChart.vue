<script setup lang="ts">
// SiteParameterChart.vue
// Dual-axis combo chart for a single site's stream-chemistry samples (points in time).
//   <SiteParameterChart :samples="samples" :site-id="siteId" />
//
// Requires: npm i chart.js
//
// Each axis has an independent style: Line, Points (scatter), or Bar. Bars are
// semi-transparent and drawn behind lines (e.g. rainfall bars under a chemistry
// line). Samples are discrete: the x-axis is a real time scale, `grace` pads the
// y-axes, and a date-range filter drives the plot and the exports.

const props = defineProps<{
  samples: any[];            // array of base_samples rows (must include `date`)
  siteId?: string | number;  // used only for download filenames
}>();

// --- Parameter registry -----------------------------------------------------
const num = (v: any): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// rainfall_amount is a category code (1-6); map to estimated depth (inches).
const RAIN_INCHES: Record<string, number> = {
  '1': 0, '2': 0.1, '3': 0.5, '4': 1, '5': 1.5, '6': 1.75,
};

type Param = { label: string; unit: string; color: string; get: (s: any) => number | null };

const PARAMS: Record<string, Param> = {
  temperature:  { label: 'Water Temp',            unit: '\u00B0C',   color: '#F97316', get: s => num(s.water_temperature) },
  ph:           { label: 'pH',                    unit: 'SU',        color: '#8B5CF6', get: s => num(s.pH) },
  do:           { label: 'Dissolved Oxygen',      unit: 'mg/L',      color: '#2563EB', get: s => num(s.dissolved_oxygen) },
  conductivity: { label: 'Conductivity',          unit: '\u03BCS/cm', color: '#059669', get: s => num(s.conductivity) },
  ecoli:        { label: 'E. coli',               unit: 'CFU/100mL', color: '#DB2777', get: s => num(s.bacteria_avg_ecoli_cfu) },
  rainfall:     { label: 'Est. Rainfall',         unit: 'in',        color: '#0EA5E9', get: s => (s.rainfall_amount != null ? RAIN_INCHES[String(s.rainfall_amount)] ?? null : null) },
  flow:         { label: 'Stream Flow (measured)', unit: 'cfs',      color: '#65A30D', get: s => num(s.stream_flow_measurement) },
  turbidity:    { label: 'Turbidity (visual 1-4)', unit: 'level',    color: '#0891B2', get: s => num(s.turbidity) },
  transparency: { label: 'Transparency Tube',     unit: 'cm',        color: '#7C3AED', get: s => num(s.transparency_tube_measure) },
};

const paramOptions = Object.entries(PARAMS).map(([key, p]) => ({ key, label: `${p.label} (${p.unit})` }));

type Style = 'line' | 'points' | 'bar';

const leftKey = ref<string>('temperature');
const rightKey = ref<string>('do');        // 'none' hides the right axis
const leftStyle = ref<Style>('line');
const rightStyle = ref<Style>('line');

// --- Date-range filter ------------------------------------------------------
const rangePreset = ref<'all' | 'ytd' | '12m' | '24m' | '90d' | 'custom'>('all');
const customFrom = ref<string>(''); // yyyy-mm-dd
const customTo = ref<string>('');

const rangeBounds = computed<{ from: number; to: number }>(() => {
  const now = new Date();
  switch (rangePreset.value) {
    case 'ytd':
      return { from: new Date(now.getFullYear(), 0, 1).getTime(), to: Infinity };
    case '12m': {
      const f = new Date(now); f.setFullYear(f.getFullYear() - 1);
      return { from: f.getTime(), to: Infinity };
    }
    case '24m': {
      const f = new Date(now); f.setFullYear(f.getFullYear() - 2);
      return { from: f.getTime(), to: Infinity };
    }
    case '90d': {
      const f = new Date(now); f.setDate(f.getDate() - 90);
      return { from: f.getTime(), to: Infinity };
    }
    case 'custom': {
      const from = customFrom.value ? Date.parse(customFrom.value) : -Infinity;
      const to = customTo.value ? Date.parse(customTo.value) + 86_400_000 - 1 : Infinity;
      return { from, to };
    }
    default:
      return { from: -Infinity, to: Infinity };
  }
});

const filteredSamples = computed(() => {
  const { from, to } = rangeBounds.value;
  return (props.samples || []).filter(s => {
    const t = s?.date ? Date.parse(s.date) : NaN;
    return Number.isFinite(t) && t >= from && t <= to;
  });
});

// --- Data shaping -----------------------------------------------------------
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
    return {
      ...base,
      type: 'bar',
      backgroundColor: p.color + 'B3', // ~70% opacity so lines/points show through
      borderWidth: 1,
      maxBarThickness: 18,             // cap width when samples are far apart
      order: 1,                        // lower = drawn behind the line
    };
  }

  return {
    ...base,
    type: 'line',
    backgroundColor: p.color,
    showLine: style === 'line',        // 'points' = markers only
    spanGaps: true,
    tension: 0.2,
    borderWidth: 2,
    borderDash: side === 'right' ? [5, 4] : undefined,
    pointRadius: 4,
    pointHoverRadius: 6,
    pointStyle: side === 'right' ? 'rectRot' : 'circle',
    order: 2,                          // higher = drawn on top of bars
  };
}

function buildDatasets() {
  const ds: any[] = [makeDataset('left')];
  if (rightKey.value !== 'none') ds.push(makeDataset('right'));
  // keep bars before lines in the array as a second safeguard for draw order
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
        callback: (v: any) =>
          new Date(v).toLocaleDateString(undefined, { month: 'short', year: '2-digit' }),
        maxRotation: 0,
        autoSkip: true,
      },
    },
    yLeft: {
      type: 'linear' as const,
      position: 'left' as const,
      grace: '10%',
      beginAtZero: leftStyle.value === 'bar',   // bars read from a zero baseline
      title: { display: true, text: `${left.label} (${left.unit})`, color: left.color },
      ticks: { color: left.color },
    },
    yRight: {
      type: 'linear' as const,
      position: 'right' as const,
      display: showRight,
      grace: '10%',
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
  chart = new ChartCtor(canvasEl.value, {
    type: 'line', // base type; individual datasets override with their own type
    data: { datasets: buildDatasets() },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'nearest', intersect: false },
      plugins: {
        legend: { position: 'top' },
        tooltip: {
          callbacks: {
            title: (items: any[]) =>
              items.length
                ? new Date(items[0].parsed.x).toLocaleDateString(undefined, {
                    year: 'numeric', month: 'short', day: 'numeric',
                  })
                : '',
          },
        },
      },
      scales: buildScales(),
    },
    plugins: [whiteBg],
  });
}

onMounted(async () => {
  const mod = await import('chart.js/auto');
  ChartCtor = mod.default;
  renderChart();
});

onBeforeUnmount(() => {
  if (chart) { chart.destroy(); chart = null; }
});

watch([leftKey, rightKey, leftStyle, rightStyle, filteredSamples], () => renderChart());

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
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function downloadCSV() {
  const leftP = PARAMS[leftKey.value];
  const rightP = rightKey.value !== 'none' ? PARAMS[rightKey.value] : null;

  const rows = filteredSamples.value
    .map(s => {
      const t = s?.date ? Date.parse(s.date) : NaN;
      if (!Number.isFinite(t)) return null;
      return {
        t,
        date: new Date(t).toISOString().slice(0, 10),
        left: leftP.get(s),
        right: rightP ? rightP.get(s) : null,
      };
    })
    .filter(Boolean)
    .sort((a: any, b: any) => a.t - b.t) as any[];

  const header = rightP
    ? ['date', `${leftP.label} (${leftP.unit})`, `${rightP.label} (${rightP.unit})`]
    : ['date', `${leftP.label} (${leftP.unit})`];

  const body = rows.map(r =>
    (rightP ? [r.date, r.left ?? '', r.right ?? ''] : [r.date, r.left ?? ''])
      .map(c => `"${c}"`).join(',')
  );

  const csv = [header.map(h => `"${h}"`).join(','), ...body].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `site-${props.siteId ?? 'data'}-${leftKey.value}-vs-${rightKey.value}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
</script>

<template>
  <div class="space-y-3">
    <!-- Row 1: axis parameters + downloads -->
    <div class="flex flex-wrap items-end gap-3">
      <div>
        <label class="block text-xs font-medium text-gray-500 mb-1">Left axis</label>
        <select v-model="leftKey"
                class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500">
          <option v-for="o in paramOptions" :key="'l-' + o.key" :value="o.key">{{ o.label }}</option>
        </select>
      </div>

      <button type="button"
              class="mb-0.5 px-2 py-2 text-gray-500 hover:text-gray-800"
              title="Swap axes"
              @click="swapAxes">
        &#8646;
      </button>

      <div>
        <label class="block text-xs font-medium text-gray-500 mb-1">Right axis</label>
        <select v-model="rightKey"
                class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500">
          <option value="none">None</option>
          <option v-for="o in paramOptions" :key="'r-' + o.key" :value="o.key">{{ o.label }}</option>
        </select>
      </div>

      <div class="ml-auto flex items-center gap-2">
        <button type="button"
                class="px-3 py-2 text-sm rounded-md border border-gray-300 hover:bg-gray-50"
                @click="downloadPNG">
          Download PNG
        </button>
        <button type="button"
                class="px-3 py-2 text-sm rounded-md border border-gray-300 hover:bg-gray-50"
                @click="downloadCSV">
          Download CSV
        </button>
      </div>
    </div>

    <!-- Row 2: per-axis style + date filter -->
    <div class="flex flex-wrap items-end gap-3">
      <div>
        <label class="block text-xs font-medium text-gray-500 mb-1">Left style</label>
        <select v-model="leftStyle"
                class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500">
          <option value="line">Line</option>
          <option value="points">Points</option>
          <option value="bar">Bar</option>
        </select>
      </div>

      <div v-if="rightKey !== 'none'">
        <label class="block text-xs font-medium text-gray-500 mb-1">Right style</label>
        <select v-model="rightStyle"
                class="rounded-md border-gray-300 shadow-sm text-sm focus:border-blue-500 focus:ring-blue-500">
          <option value="line">Line</option>
          <option value="points">Points</option>
          <option value="bar">Bar</option>
        </select>
      </div>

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

    <div class="relative" style="height: 360px;">
      <canvas ref="canvasEl"></canvas>
    </div>

    <p v-if="!hasAnyData" class="text-center text-sm text-gray-500 py-4">
      No numeric stream data to plot for this range.
    </p>
  </div>
</template>