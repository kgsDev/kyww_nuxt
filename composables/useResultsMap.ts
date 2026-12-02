// composables/useResultsMap.ts
// ArcGIS map for the public results page: graded site bubbles + HUC-12 choropleth,
// reference layers from utils/resultsMapConfig.ts, and screenshot capture for the PDF report.
import {
  GRADE_CLASSES, NO_DATA_COLOR, HUC12_LAYER, REFERENCE_LAYERS,
  type ResultsParam, type ReferenceLayer,
} from '~/utils/resultsMapConfig';

export type ResultsView = 'sites' | 'huc12' | 'both';

const KY_EXTENT = { xmin: -89.6, ymin: 36.45, xmax: -81.9, ymax: 39.2, spatialReference: { wkid: 4326 } };

const PARAM_LABEL: Record<ResultsParam, string> = {
  wqi: 'WQI', ph: 'pH', do: 'Dissolved oxygen', cond: 'Conductivity', ecoli: 'E. coli',
};

// Normalise a HUC-12 code from a service (may be a number that lost its leading zero).
export const normHuc = (v: any) => (v == null ? '' : String(v).replace(/\.0+$/, '').padStart(12, '0'));

function el(tag: string, attrs: Record<string, string> = {}, text?: string) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
}

/** Popup body (DOM node, so links survive the popup sanitizer). */
function gradeTable(rec: any) {
  const t = el('table', { style: 'width:100%;border-collapse:collapse;font-size:12px' });
  const head = el('tr');
  ['Parameter', 'Mean', 'QI', 'Grade', 'n'].forEach(h => head.appendChild(el('th', { style: 'text-align:left;padding:2px 4px;border-bottom:1px solid #ddd' }, h)));
  t.appendChild(head);
  const rows: [string, any, any, any, any][] = [
    ['pH (SU)', rec.ph, rec.ph_qi, rec.ph_grade, rec.ph_n],
    ['DO (mg/L)', rec.do, rec.do_qi, rec.do_grade, rec.do_n],
    ['Cond. (µS/cm)', rec.cond, rec.cond_qi, rec.cond_grade, rec.cond_n],
    ['E. coli (MPN)', rec.ecoli != null ? Math.round(rec.ecoli).toLocaleString() : null, rec.ecoli_qi, rec.ecoli_grade, rec.ecoli_n],
    ['WQI', '', rec.wqi, rec.wqi_grade, rec.wqi_n],
  ];
  for (const r of rows) {
    const tr = el('tr', r[0] === 'WQI' ? { style: 'font-weight:600;border-top:1px solid #ddd' } : {});
    r.forEach(c => tr.appendChild(el('td', { style: 'padding:2px 4px' }, c == null || c === '' ? (c === '' ? '' : '–') : String(c))));
    t.appendChild(tr);
  }
  return t;
}

export function useResultsMap() {
  const ready = ref(false);
  const error = ref<string | null>(null);
  const view = shallowRef<any>(null);

  let modules: any = null;
  let map: any = null;
  let sitesLayer: any = null;
  let hucLayer: any = null;
  let sitesBlobUrl: string | null = null;
  let hucByCode = new Map<string, any>();
  let currentData: any = null;
  const state = { param: 'wqi' as ResultsParam, mode: 'both' as ResultsView };

  async function loadModules() {
    const [Map, MapView, FeatureLayer, GeoJSONLayer, MapImageLayer, TileLayer, ImageryLayer, WMSLayer,
      Layer, LayerList, Legend, Expand, Home, ScaleBar, reactiveUtils] = await Promise.all([
      import('@arcgis/core/Map'), import('@arcgis/core/views/MapView'),
      import('@arcgis/core/layers/FeatureLayer'), import('@arcgis/core/layers/GeoJSONLayer'),
      import('@arcgis/core/layers/MapImageLayer'), import('@arcgis/core/layers/TileLayer'),
      import('@arcgis/core/layers/ImageryLayer'), import('@arcgis/core/layers/WMSLayer'),
      import('@arcgis/core/layers/Layer'), import('@arcgis/core/widgets/LayerList'),
      import('@arcgis/core/widgets/Legend'), import('@arcgis/core/widgets/Expand'),
      import('@arcgis/core/widgets/Home'), import('@arcgis/core/widgets/ScaleBar'),
      import('@arcgis/core/core/reactiveUtils'),
    ]);
    return {
      Map: Map.default, MapView: MapView.default, FeatureLayer: FeatureLayer.default,
      GeoJSONLayer: GeoJSONLayer.default, MapImageLayer: MapImageLayer.default, TileLayer: TileLayer.default,
      ImageryLayer: ImageryLayer.default, WMSLayer: WMSLayer.default, Layer: Layer.default,
      LayerList: LayerList.default, Legend: Legend.default, Expand: Expand.default,
      Home: Home.default, ScaleBar: ScaleBar.default, reactiveUtils,
    };
  }

  async function makeReferenceLayer(cfg: ReferenceLayer) {
    const M = modules;
    const common = { id: cfg.id, title: cfg.title, visible: cfg.visible, opacity: cfg.opacity ?? 1 };
    const outline = (color: string, width: number) => ({
      type: 'simple', symbol: { type: 'simple-fill', color: [0, 0, 0, 0], outline: { color, width } },
    });
    try {
      switch (cfg.kind) {
        case 'feature':
          if (!cfg.url) return null;
          return new M.FeatureLayer({
            ...common, url: cfg.url,
            ...(cfg.id === 'basins' ? { renderer: outline('#1f2937', 2) } : {}),
            legendEnabled: cfg.group === 'reference',
          });
        case 'geojson':
          if (!cfg.url) return null;
          return new M.GeoJSONLayer({ ...common, url: cfg.url, renderer: outline('#6b7280', 0.6), legendEnabled: false });
        case 'map-image': return cfg.url ? new M.MapImageLayer({ ...common, url: cfg.url }) : null;
        case 'tile':      return cfg.url ? new M.TileLayer({ ...common, url: cfg.url }) : null;
        case 'imagery':   return cfg.url ? new M.ImageryLayer({ ...common, url: cfg.url }) : null;
        case 'wms':
          return cfg.url ? new M.WMSLayer({ ...common, url: cfg.url, ...(cfg.wmsLayer ? { sublayers: [{ name: cfg.wmsLayer }] } : {}) }) : null;
        case 'portal':
          if (!cfg.itemId) return null;
          const lyr = await M.Layer.fromPortalItem({ portalItem: { id: cfg.itemId } } as any);
          Object.assign(lyr, common);
          return lyr;
      }
    } catch (e) {
      console.warn(`[results map] reference layer "${cfg.id}" failed to load`, e);
    }
    return null;
  }

  async function init(container: HTMLElement) {
    try {
      modules = await loadModules();
      const M = modules;
      map = new M.Map({ basemap: 'gray-vector' });
      view.value = new M.MapView({
        container, map, extent: KY_EXTENT,
        constraints: { rotationEnabled: false, minZoom: 6, maxZoom: 16 },
        popup: { dockEnabled: false },
      });

      if (HUC12_LAYER.url) {
        hucLayer = new M.FeatureLayer({
          url: HUC12_LAYER.url, title: 'Watershed (HUC-12) grade',
          outFields: [HUC12_LAYER.codeField, HUC12_LAYER.nameField], opacity: 0.8,
          popupTemplate: { title: `{${HUC12_LAYER.nameField}}`, content: hucPopup },
        });
      }

      const refs = await Promise.all(REFERENCE_LAYERS.filter(l => l.group === 'reference').map(makeReferenceLayer));
      const base = await Promise.all(REFERENCE_LAYERS.filter(l => l.group === 'base').map(makeReferenceLayer));
      // z-order: reference (bottom) → HUC choropleth → basins/counties/streams → sites (added later, on top)
      map.addMany([...refs, hucLayer, ...base].filter(Boolean));

      view.value.ui.add(new M.Home({ view: view.value }), 'top-left');
      view.value.ui.add(new M.ScaleBar({ view: view.value, unit: 'dual' }), 'bottom-left');
      view.value.ui.add(new M.Expand({
        view: view.value, expandTooltip: 'Layers', expanded: false,
        content: new M.LayerList({ view: view.value }),
      }), 'top-right');
      view.value.ui.add(new M.Expand({
        view: view.value, expandTooltip: 'Legend', expanded: true,
        content: new M.Legend({ view: view.value }),
      }), 'bottom-right');

      await view.value.when();
      ready.value = true;
    } catch (e: any) {
      console.error('[results map] init failed', e);
      error.value = e?.message || 'Map failed to load';
    }
  }

  function hucPopup({ graphic }: any) {
    const rec = hucByCode.get(normHuc(graphic.attributes[HUC12_LAYER.codeField]));
    const div = el('div');
    if (!rec) { div.textContent = 'No Watershed Watch samples in this watershed for the selected period.'; return div; }
    div.appendChild(el('p', { style: 'margin:0 0 6px' },
      `${rec.basin ?? ''} basin · ${rec.sites} site${rec.sites === 1 ? '' : 's'} · ${rec.events} visit${rec.events === 1 ? '' : 's'}`));
    div.appendChild(gradeTable(rec));
    return div;
  }

  function sitePopup({ graphic }: any) {
    const a = graphic.attributes;
    const div = el('div');
    div.appendChild(el('p', { style: 'margin:0 0 6px' },
      `Site ${a.site_id} · ${a.basin ?? ''} basin · ${a.county ?? ''} County · ${a.events} visit${a.events === 1 ? '' : 's'}`));
    div.appendChild(gradeTable(a));
    const link = el('a', { href: `/sites/${a.site_id}`, style: 'display:inline-block;margin-top:6px;color:#2563eb' }, 'Site page →');
    div.appendChild(link);
    return div;
  }

  const uniqueInfos = (symbolFor: (color: string) => any) => [
    ...GRADE_CLASSES.map(g => ({ value: g.cls, label: g.label, symbol: symbolFor(g.color) })),
  ];

  function siteRenderer(param: ResultsParam) {
    return {
      type: 'unique-value',
      field: `${param}_cls`,
      legendOptions: { title: `Site grade — ${PARAM_LABEL[param]}` },
      defaultLabel: 'Not graded',
      defaultSymbol: { type: 'simple-marker', color: NO_DATA_COLOR, outline: { color: '#4b5563', width: 0.5 } },
      uniqueValueInfos: uniqueInfos(color => ({ type: 'simple-marker', color, outline: { color: '#1f2937', width: 0.6 } })),
      visualVariables: [{
        type: 'size', field: 'events',
        legendOptions: { title: 'Visits in period' },
        stops: [{ value: 1, size: 7 }, { value: 3, size: 11 }, { value: 8, size: 17 }, { value: 20, size: 26 }],
      }],
    };
  }

  function hucRenderer(param: ResultsParam) {
    const key = `${param}_cls`;
    const dict = Object.fromEntries([...hucByCode.entries()].map(([code, r]) => [code, r[key] ?? 'NA']));
    const f = HUC12_LAYER.codeField.replace(/"/g, '');
    const expr = `
      var d = ${JSON.stringify(dict)};
      var h = $feature["${f}"];
      if (IsEmpty(h)) { return "none"; }
      if (TypeOf(h) == "Number") { h = Text(h, "000000000000"); }
      if (HasKey(d, h)) { return d[h]; }
      return "none";`;
    return {
      type: 'unique-value',
      valueExpression: expr,
      valueExpressionTitle: `Watershed grade — ${PARAM_LABEL[param]}`,
      legendOptions: { title: `Watershed (HUC-12) grade — ${PARAM_LABEL[param]}` },
      defaultLabel: 'Not sampled',
      defaultSymbol: { type: 'simple-fill', color: [0, 0, 0, 0], outline: { color: [120, 120, 120, 0.35], width: 0.3 } },
      uniqueValueInfos: [
        ...uniqueInfos(color => ({ type: 'simple-fill', color, outline: { color: [80, 80, 80, 0.6], width: 0.4 } })),
        { value: 'NA', label: 'Sampled, not graded', symbol: { type: 'simple-fill', color: NO_DATA_COLOR, outline: { color: [80, 80, 80, 0.6], width: 0.4 } } },
      ],
    };
  }

  /** Replace data (new API response). Rebuilds the sites layer from a Blob URL. */
  function setData(data: any) {
    if (!modules || !map) return;
    currentData = data;
    hucByCode = new Map((data?.huc12 || []).map((h: any) => [normHuc(h.huc12), h]));

    if (sitesLayer) { map.remove(sitesLayer); sitesLayer.destroy(); }
    if (sitesBlobUrl) URL.revokeObjectURL(sitesBlobUrl);
    sitesBlobUrl = URL.createObjectURL(new Blob([JSON.stringify(data.sites)], { type: 'application/json' }));
    sitesLayer = new modules.GeoJSONLayer({
      url: sitesBlobUrl, title: 'Monitoring sites', outFields: ['*'],
      popupTemplate: { title: '{stream_name}', content: sitePopup },
      orderBy: [{ field: 'events', order: 'ascending' }], // ascending = smaller bubbles drawn on top
    });
    map.add(sitesLayer); // top of the stack
    applyTheme(state.param, state.mode);
  }

  function applyTheme(param: ResultsParam, mode: ResultsView) {
    state.param = param; state.mode = mode;
    if (sitesLayer) {
      sitesLayer.renderer = siteRenderer(param) as any;
      sitesLayer.visible = mode !== 'huc12';
    }
    if (hucLayer) {
      hucLayer.renderer = hucRenderer(param) as any;
      hucLayer.visible = mode !== 'sites';
    }
  }

  /** Render a theme off-screen-ish and return a PNG data URL of the whole-state extent. */
  async function capture(param: ResultsParam, mode: ResultsView, width = 1600) {
    const v = view.value;
    if (!v) throw new Error('Map not ready');
    const prev = { ...state, extent: v.extent?.clone() };
    v.popup?.close?.();
    applyTheme(param, mode);
    await v.goTo(KY_EXTENT, { animate: false });
    await modules.reactiveUtils.whenOnce(() => !v.updating);
    await new Promise(r => setTimeout(r, 250)); // let label/feature tiles settle
    // width only: height follows the view's aspect ratio (no stretching)
    const shot = await v.takeScreenshot({ format: 'png', width });
    applyTheme(prev.param, prev.mode);
    if (prev.extent) await v.goTo(prev.extent, { animate: false });
    return shot.dataUrl as string;
  }

  function destroy() {
    if (sitesBlobUrl) URL.revokeObjectURL(sitesBlobUrl);
    view.value?.destroy();
    view.value = null; map = null; sitesLayer = null; hucLayer = null;
  }

  return { ready, error, view, init, setData, applyTheme, capture, destroy, hasHucLayer: () => !!hucLayer };
}
