// utils/resultsCharts.ts
// Chart.js configurations for the results page "Charts" tab and the PDF report.
// Pure functions: pass the /api/results response, get a Chart.js config back.
import { GRADE_CLASSES, NO_DATA_COLOR, gradeColor, RESULTS_PARAMS, type ResultsParam } from './resultsMapConfig';
import { QI_CURVES, QI_REFERENCE_LINES, GRADE_BANDS, gradeClassOf, gradeOf } from './resultsGrades';

export type CurveParam = 'ph' | 'do' | 'cond' | 'ecoli';
export const CURVE_PARAMS: CurveParam[] = ['ph', 'do', 'cond', 'ecoli'];

const UNITS: Record<CurveParam, string> = { ph: 'SU', do: 'mg/L', cond: 'µS/cm', ecoli: 'MPN/100 mL' };
const TITLES: Record<CurveParam, string> = { ph: 'pH', do: 'Dissolved Oxygen', cond: 'Conductivity', ecoli: 'E. coli' };

export function rgba(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ---- Plugins ---------------------------------------------------------------------------

/** Shades A–F score bands behind the data. options: { axis: 'x' | 'y' } (the 0–100 axis). */
export const gradeBandsPlugin = {
  id: 'kywwGradeBands',
  beforeDatasetsDraw(chart: any, _args: any, opts: any) {
    const axis = opts?.axis; if (!axis) return;
    const scale = chart.scales[axis]; const a = chart.chartArea; const ctx = chart.ctx;
    if (!scale) return;
    ctx.save();
    for (const b of GRADE_BANDS) {
      const p0 = scale.getPixelForValue(b.from); const p1 = scale.getPixelForValue(b.to);
      ctx.fillStyle = rgba(gradeColor(b.cls), b.cls === 'C' ? 0.6 : 0.35);
      if (axis === 'y') ctx.fillRect(a.left, Math.min(p0, p1), a.right - a.left, Math.abs(p1 - p0));
      else ctx.fillRect(Math.min(p0, p1), a.top, Math.abs(p1 - p0), a.bottom - a.top);
      if (opts.labels !== false) {
        ctx.fillStyle = 'rgba(17,24,39,0.55)'; ctx.font = 'bold 12px sans-serif';
        if (axis === 'y') { ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(b.cls, a.right - 6, (p0 + p1) / 2); }
        else { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(b.cls, (p0 + p1) / 2, a.top - 2); }
      }
    }
    ctx.restore();
  },
};

/** White canvas background so exported PNGs aren't transparent/black. */
export const whiteBgPlugin = {
  id: 'kywwWhiteBg',
  beforeDraw(chart: any) {
    const { ctx, width, height } = chart;
    ctx.save(); ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height); ctx.restore();
  },
};

/** Writes "score grade" at the end of each horizontal bar. */
export const barLabelPlugin = {
  id: 'kywwBarLabels',
  afterDatasetsDraw(chart: any, _args: any, opts: any) {
    if (!opts?.enabled) return;
    const ctx = chart.ctx; const meta = chart.getDatasetMeta(0); const ds = chart.data.datasets[0];
    ctx.save(); ctx.font = `${opts.fontSize || 11}px sans-serif`; ctx.fillStyle = '#111827'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    meta.data.forEach((bar: any, i: number) => {
      const v = ds.data[i]; if (v == null) return;
      ctx.fillText(`${Math.round(v)} ${gradeOf(Math.round(v)) ?? ''}`, bar.x + 4, bar.y);
    });
    ctx.restore();
  },
};

export const CHART_PLUGINS = [whiteBgPlugin, gradeBandsPlugin, barLabelPlugin];

// ---- Data helpers ----------------------------------------------------------------------

/** Turn the API's compact visits table into objects. */
export function visitsOf(data: any): any[] {
  const v = data?.visits; if (!v?.rows) return [];
  return v.rows.map((r: any[]) => Object.fromEntries(v.fields.map((f: string, i: number) => [f, r[i]])));
}

// ---- 1. Quality-index curve with every visit plotted on it -----------------------------

export function curveChartConfig(param: CurveParam, data: any, opts: { animate?: boolean } = {}) {
  const visits = visitsOf(data).filter(v => v[param] != null && v[`${param}_qi`] != null);
  const isLog = param === 'ecoli';
  const xOf = (x: number) => (isLog ? Math.max(x, 1) : x); // log axis can't show 0

  const maxVal = Math.max(0, ...visits.map(v => v[param]));
  const xRange: Record<CurveParam, [number, number]> = {
    ph: [3, 12],
    do: [0, Math.max(16, Math.ceil(maxVal + 1))],
    cond: [0, Math.max(1600, Math.ceil(maxVal / 100) * 100 + 100)],
    ecoli: [1, Math.max(30000, maxVal * 1.2)],
  };
  const [xmin, xmax] = xRange[param];

  const curves = param === 'cond'
    ? [{ label: 'Q-index, Bluegrass bioregion', pts: QI_CURVES.condBG, dash: [] as number[] },
       { label: 'Q-index, other bioregions', pts: QI_CURVES.condOther, dash: [5, 4] }]
    : [{ label: 'Q-index', pts: (QI_CURVES as any)[param], dash: [] as number[] }];

  // On a log axis a straight segment between breakpoints is drawn as a curve, so sample each
  // segment densely; otherwise the plotted visits would sit off the drawn line.
  const densify = (pts: { x: number; y: number }[]) => {
    if (!isLog) return pts;
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      for (let k = 0; k < 24; k++) {
        const x = Math.exp(Math.log(a.x) + (Math.log(b.x) - Math.log(a.x)) * (k / 24));
        out.push({ x, y: a.y + (b.y - a.y) * ((x - a.x) / (b.x - a.x)), knot: k === 0 } as any);
      }
    }
    out.push({ ...pts[pts.length - 1], knot: true } as any);
    return out;
  };

  const curveDatasets = curves.map(c => {
    let pts = c.pts.map(([x, y]: any) => ({ x: xOf(x), y }));
    // extend flat ends to the axis edges
    if (pts[0].x > xmin) pts = [{ x: xmin, y: pts[0].y }, ...pts];
    if (pts[pts.length - 1].x < xmax) pts = [...pts, { x: xmax, y: pts[pts.length - 1].y }];
    pts = densify(pts);
    return {
      label: c.label, data: pts, showLine: true, borderColor: '#111827', backgroundColor: '#111827',
      borderWidth: 2, borderDash: c.dash,
      // dots only on the real breakpoints, not on the axis-edge extensions or log-scale samples
      pointRadius: (ctx: any) => (ctx.raw?.x === xmin || ctx.raw?.x === xmax || (isLog && !ctx.raw?.knot) ? 0 : 3),
      order: 1, kind: 'curve',
    };
  });

  const refDatasets = (QI_REFERENCE_LINES[param] || []).map(r => ({
    label: r.label, data: [{ x: xmin, y: r.qi }, { x: xmax, y: r.qi }], showLine: true,
    borderColor: r.color, borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0, order: 2, kind: 'ref',
  }));

  const pointDatasets = GRADE_CLASSES.map(g => {
    const pts = visits
      .filter(v => gradeClassOf(v[`${param}_qi`]) === g.cls)
      .map(v => ({ x: xOf(v[param]), y: v[`${param}_qi`], site: v.site_id, date: v.date, raw: v[param], bg: v.bg }));
    return {
      label: `${g.cls} (${pts.length})`, data: pts, showLine: false,
      backgroundColor: rgba(g.color, 0.85), borderColor: '#374151', borderWidth: 0.6,
      pointRadius: 4, pointHoverRadius: 6,
      pointStyle: param === 'cond' ? pts.map(p => (p.bg ? 'circle' : 'triangle')) : 'circle',
      order: 0, kind: 'visit',
    };
  }).filter(d => d.data.length);

  return {
    type: 'scatter',
    data: { datasets: [...pointDatasets, ...curveDatasets, ...refDatasets] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: opts.animate ? undefined : false,
      plugins: {
        title: { display: true, text: `${TITLES[param]} — ${visits.length} visits`, font: { size: 14, weight: 'bold' } },
        legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 }, usePointStyle: true } },
        kywwGradeBands: { axis: 'y' },
        tooltip: {
          filter: (item: any) => item.dataset.kind === 'visit',
          callbacks: {
            label: (c: any) => {
              const r = c.raw;
              const val = param === 'ecoli' ? Math.round(r.raw).toLocaleString() : r.raw;
              const bio = param === 'cond' ? (r.bg ? ' · Bluegrass' : ' · other bioregion') : '';
              return `Site ${r.site} · ${r.date}: ${val} ${UNITS[param]} → QI ${r.y} (${gradeOf(r.y)})${bio}`;
            },
          },
        },
      },
      scales: {
        x: {
          type: isLog ? 'logarithmic' : 'linear', min: xmin, max: xmax,
          title: { display: true, text: `${TITLES[param]} (${UNITS[param]})${isLog ? ' — log scale' : ''}` },
          ...(isLog ? { ticks: { callback: (v: number) => ([1, 10, 100, 1000, 10000, 100000].includes(v) ? v.toLocaleString() : '') } } : {}),
        },
        y: { min: 0, max: 100, ticks: { stepSize: 20 }, title: { display: true, text: 'Quality index (QI)' } },
      },
    },
  };
}

// ---- 2. Grade distribution (count of sites or watersheds per grade, per parameter) ------

export function distributionChartConfig(rows: any[], title: string, opts: { animate?: boolean } = {}) {
  const params = RESULTS_PARAMS.map(p => p.id);
  const labels = RESULTS_PARAMS.map(p => p.short);
  const graded = (p: string) => rows.filter(r => (r[`${p}_cls`] ?? 'NA') !== 'NA').length;
  const datasets = GRADE_CLASSES.map(g => ({
    label: g.cls,
    data: params.map(p => rows.filter(r => r[`${p}_cls`] === g.cls).length),
    backgroundColor: g.color, borderColor: '#6b7280', borderWidth: 0.5,
  }));
  return {
    type: 'bar',
    data: { labels, datasets },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: opts.animate ? undefined : false,
      plugins: {
        title: { display: true, text: title, font: { size: 14, weight: 'bold' } },
        legend: { position: 'bottom', labels: { boxWidth: 12 } },
        tooltip: {
          callbacks: {
            label: (c: any) => {
              const total = graded(params[c.dataIndex]) || 1;
              return `${c.dataset.label}: ${c.raw} (${Math.round((100 * c.raw) / total)}%)`;
            },
          },
        },
      },
      scales: {
        x: { stacked: true, title: { display: true, text: 'Number graded' }, ticks: { precision: 0 } },
        y: { stacked: true },
      },
    },
  };
}

// ---- 3. Scores by area (basins, counties, watersheds) -----------------------------------

/** Bar thickness and text size for the area chart: few rows (basins) get big bars and text,
 *  many rows (counties, watersheds) stay compact. */
export function areaChartScale(n: number) {
  if (n <= 12) return { rowPx: 44, font: 15, labelFont: 14 };
  if (n <= 30) return { rowPx: 30, font: 13, labelFont: 12 };
  return { rowPx: 20, font: 11, labelFont: 11 };
}

export function areaChartConfig(rows: any[], param: ResultsParam, nameKey: string, title: string, opts: { animate?: boolean } = {}) {
  const key = param === 'wqi' ? 'wqi' : `${param}_qi`;
  const list = rows.filter(r => r[key] != null).sort((a, b) => b[key] - a[key]);
  const sc = areaChartScale(list.length);
  return {
    type: 'bar',
    data: {
      labels: list.map(r => r[nameKey]),
      datasets: [{
        label: RESULTS_PARAMS.find(p => p.id === param)!.label,
        data: list.map(r => r[key]),
        backgroundColor: list.map(r => gradeColor(gradeClassOf(r[key]))),
        borderColor: '#374151', borderWidth: sc.rowPx > 30 ? 1.2 : 0.8, barPercentage: 0.8, categoryPercentage: 0.9,
        meta: list.map(r => ({ sites: r.sites, events: r.events })),
      }],
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: opts.animate ? undefined : false,
      layout: { padding: { right: sc.labelFont * 4, top: 18 } },
      plugins: {
        title: { display: true, text: title, font: { size: sc.font + 1, weight: 'bold' } },
        legend: { display: false },
        kywwGradeBands: { axis: 'x', labels: true },
        kywwBarLabels: { enabled: true, fontSize: sc.labelFont },
        tooltip: {
          callbacks: {
            label: (c: any) => {
              const m = c.dataset.meta?.[c.dataIndex] || {};
              return `${Math.round(c.raw)} (${gradeOf(Math.round(c.raw))}) · ${m.sites ?? '?'} sites, ${m.events ?? '?'} visits`;
            },
          },
        },
      },
      scales: {
        x: {
          min: 0, max: 100, ticks: { stepSize: 20, font: { size: sc.font - 1 } },
          title: { display: true, text: param === 'wqi' ? 'WQI' : 'Mean quality index', font: { size: sc.font } },
        },
        y: { ticks: { autoSkip: false, font: { size: sc.font } } },
      },
    },
  };
}

/** Height in px that keeps area-chart bars readable. */
export const areaChartHeight = (n: number) => Math.max(200, 90 + n * areaChartScale(n).rowPx);

// ---- PDF: render configs to PNG data URLs off-screen ------------------------------------

export async function renderChartPng(Chart: any, config: any, width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  Object.assign(canvas.style, { position: 'fixed', left: '-10000px', top: '0', width: `${width}px`, height: `${height}px` });
  document.body.appendChild(canvas);
  const cfg = { ...config, options: { ...config.options, responsive: false, animation: false, devicePixelRatio: 2 } };
  const chart = new Chart(canvas.getContext('2d'), { ...cfg, plugins: CHART_PLUGINS });
  chart.update('none');
  const url = chart.toBase64Image('image/png', 1);
  chart.destroy(); canvas.remove();
  return url as string;
}

export interface ReportCharts { curves: { title: string; url: string }[]; distSites?: string; distHucs?: string; basins?: string }

export async function renderReportCharts(data: any): Promise<ReportCharts> {
  const Chart = (await import('chart.js/auto')).default;
  const curves = [];
  for (const p of CURVE_PARAMS) curves.push({ title: TITLES[p], url: await renderChartPng(Chart, curveChartConfig(p, data), 640, 420) });
  const siteRows = (data.sites?.features || []).map((f: any) => f.properties);
  return {
    curves,
    distSites: await renderChartPng(Chart, distributionChartConfig(siteRows, 'Sites by grade'), 640, 300),
    distHucs: data.huc12?.length ? await renderChartPng(Chart, distributionChartConfig(data.huc12, 'Watersheds (HUC-12) by grade'), 640, 300) : undefined,
    basins: data.basins?.length ? await renderChartPng(Chart, areaChartConfig(data.basins, 'wqi', 'basin', 'River basin WQI'), 1300, areaChartHeight(data.basins.length)) : undefined,
  };
}

export { NO_DATA_COLOR };
