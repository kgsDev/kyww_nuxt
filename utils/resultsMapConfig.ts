// utils/resultsMapConfig.ts
// Configuration for the public results map (/results). Edit URLs here, not in the page.
// Any layer whose url/itemId is empty is skipped, so placeholders are safe to leave in.

export type ResultsParam = 'wqi' | 'ph' | 'do' | 'cond' | 'ecoli';

export const RESULTS_PARAMS: { id: ResultsParam; label: string; short: string; unit: string }[] = [
  { id: 'wqi',   label: 'Water Quality Index (WQI)', short: 'WQI',          unit: '' },
  { id: 'ph',    label: 'pH',                         short: 'pH',           unit: 'SU' },
  { id: 'do',    label: 'Dissolved Oxygen',           short: 'DO',           unit: 'mg/L' },
  { id: 'cond',  label: 'Conductivity',               short: 'Conductivity', unit: 'µS/cm' },
  { id: 'ecoli', label: 'E. coli',                    short: 'E. coli',      unit: 'MPN/100 mL' },
];

// Grade classes (letter without +/-). Red-yellow-blue, readable for most colour-vision types.
// Keep in sync with any print legend; colours are applied with inline styles (no dynamic Tailwind).
export const GRADE_CLASSES = [
  { cls: 'A',  label: 'A (80–100)', color: '#2c7bb6' },
  { cls: 'B',  label: 'B (60–79)',  color: '#abd9e9' },
  { cls: 'C',  label: 'C (40–59)',  color: '#ffffbf' },
  { cls: 'D',  label: 'D (20–39)',  color: '#fdae61' },
  { cls: 'F',  label: 'F (<20)',    color: '#d7191c' },
];
export const NO_DATA_COLOR = '#d1d5db';

export const gradeColor = (cls?: string | null) =>
  GRADE_CLASSES.find(g => g.cls === cls)?.color ?? NO_DATA_COLOR;

// ---- Operational layers -------------------------------------------------------------
// HUC-12 polygons: the field holding the 12-digit code. Numeric or text both work
// (leading zeros are restored in the renderer's Arcade expression).
export const HUC12_LAYER = {
  url: '',            // e.g. 'https://kgs.uky.edu/arcgis/rest/services/WWKY/Results/MapServer/1'
  codeField: 'HUC_12',
  nameField: 'HU_12_NAME',
};

export interface ReferenceLayer {
  id: string;
  title: string;
  kind: 'feature' | 'map-image' | 'tile' | 'imagery' | 'wms' | 'portal' | 'geojson';
  url?: string;       // service URL (or GeoJSON path for kind 'geojson')
  itemId?: string;    // ArcGIS Online item id for kind 'portal'
  wmsLayer?: string;  // sublayer name for kind 'wms'
  visible: boolean;
  opacity?: number;
  group: 'base' | 'reference';
}

// Order = draw order (first is bottom). Basins/counties/streams are "base" context layers.
export const REFERENCE_LAYERS: ReferenceLayer[] = [
  // --- toggled off by default ---
  { id: 'nlcd',      title: 'Land cover (NLCD)',                 kind: 'wms',      url: '', wmsLayer: '', visible: false, opacity: 0.6, group: 'reference' },
  { id: 'karst',     title: 'Karst potential',                   kind: 'map-image', url: '', visible: false, opacity: 0.5, group: 'reference' },
  { id: 'ecoregion', title: 'Level IV ecoregions',               kind: 'feature',  url: 'https://services3.arcgis.com/ghsX9CKghMvyYjBU/arcgis/rest/services/Ky_Level_III_IV_Ecoregions_WM_gdb/FeatureServer', visible: false, opacity: 0.5, group: 'reference' },
  { id: 'priority',  title: 'KDOW priority watersheds',          kind: 'portal',   itemId: '387c8aaf15e148b88aef828710f09e80', visible: false, opacity: 0.6, group: 'reference' },
  { id: '305b',      title: 'KDOW 305(b) impaired waters',       kind: 'feature',  url: '', visible: false, group: 'reference' },
  { id: 'wris_ww',   title: 'WRIS wastewater facilities',        kind: 'feature',  url: '', visible: false, group: 'reference' },
  // --- on by default ---
  { id: 'basins',    title: 'River basins (HUC-6)',              kind: 'feature',  url: '', visible: true, group: 'base' },
  { id: 'counties',  title: 'Counties',                          kind: 'geojson',  url: '/data/ky_counties.geojson', visible: true, group: 'base' },
  { id: 'streams',   title: 'Streams (NHD 1:100k)',              kind: 'feature',  url: '', visible: true, group: 'base' },
];
