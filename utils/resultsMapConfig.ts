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
  url: 'https://kgs.uky.edu/arcgis/rest/services/WaterWatch/WWKYBasins_HUC12/MapServer/1',
  codeField: 'HUC12',
  nameField: 'Name',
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
  /** Optional ArcGIS layer properties passed straight through (renderer, labelingInfo, popupTemplate, outFields…). */
  props?: Record<string, any>;
  /**
   * Popup when the layer is clicked. Default: title from the layer's display field, body lists
   * every attribute except system fields (OBJECTID, Shape…, GlobalID). `false` turns it off.
   * `title` uses {FIELD} placeholders; `fields` picks and orders the fields shown (case-insensitive).
   * A `popupTemplate` in `props` overrides all of this.
   */
  popup?: false | { title?: string; fields?: string[] };
}

// ---- Ecoregion symbology ------------------------------------------------------------
// Coloured by WQI bioregion (the grouping that sets conductivity breakpoints), outlined and
// labelled by Level IV code. Bioregion comes from the L4 code, mirroring public.ref_bioregion.
const BIOREGION_EXPR = `
  var c = Lower($feature.US_L4CODE);
  if (IsEmpty(c)) { return "Unknown"; }
  if (Includes(["71b","71d","71k","71l"], c)) { return "BG"; }
  var l3 = Left(c, 2);
  if (Includes(["68","69","70"], l3)) { return "MT"; }
  if (Includes(["72","73","74"], l3)) { return "MVIR"; }
  if (l3 == "71") { return "PR"; }
  return "Unknown";`;

// Muted qualitative colours chosen not to clash with the A–F grade palette.
export const BIOREGIONS = [
  { code: 'BG',   label: 'Bluegrass (BG)',                     color: [178, 156, 210] },
  { code: 'PR',   label: 'Pennyroyal (PR)',                    color: [141, 205, 180] },
  { code: 'MT',   label: 'Mountains (MT)',                     color: [201, 167, 124] },
  { code: 'MVIR', label: 'Mississippi Valley–Interior River (MVIR)', color: [229, 166, 198] },
];

const ECOREGION_PROPS = {
  outFields: ['US_L4CODE', 'US_L4NAME', 'US_L3NAME'],
  renderer: {
    type: 'unique-value',
    valueExpression: BIOREGION_EXPR,
    valueExpressionTitle: 'WQI bioregion',
    legendOptions: { title: 'Ecoregion (WQI bioregion)' },
    uniqueValueInfos: BIOREGIONS.map(b => ({
      value: b.code, label: b.label,
      symbol: { type: 'simple-fill', color: [...b.color, 0.55], outline: { color: [90, 90, 90, 0.7], width: 0.5 } },
    })),
    defaultSymbol: { type: 'simple-fill', color: [0, 0, 0, 0], outline: { color: [90, 90, 90, 0.7], width: 0.5 } },
    defaultLabel: 'Other',
  },
  labelingInfo: [{
    labelExpressionInfo: { expression: '$feature.US_L4NAME' },
    minScale: 2500000, // labels appear once zoomed in a little past statewide
    symbol: { type: 'text', color: [60, 60, 60, 1], haloColor: [255, 255, 255, 0.9], haloSize: 1, font: { size: 9, weight: 'bold' } },
  }],
  popupTemplate: {
    title: '{US_L4CODE} – {US_L4NAME}',
    expressionInfos: [{ name: 'bio', title: 'WQI bioregion', expression: BIOREGION_EXPR }],
    content: 'Level III: {US_L3NAME}<br>WQI bioregion: {expression/bio}',
  },
};

// Order = draw order (first is bottom). Basins/counties/streams are "base" context layers.
export const REFERENCE_LAYERS: ReferenceLayer[] = [
  // --- toggled off by default ---
  { id: 'nlcd',      title: 'Land cover (NLCD)',                 kind: 'map-image', url: 'https://kygisserver.ky.gov/arcgis/rest/services/WGS84WM_Services/Ky_Landcover_NLCD21_WGS84WM/MapServer', visible: false, opacity: 0.5, group: 'reference' },
  { id: 'karst',     title: 'Karst potential',                   kind: 'map-image', url: 'https://kgs.uky.edu/arcgis/rest/services/GeologicMapData/KY500KKarstPotential_WGS84/MapServer/', visible: false, opacity: 0.5, group: 'reference' },
  { id: 'ecoregion', title: 'Level IV ecoregions',               kind: 'feature',  url: 'https://services3.arcgis.com/ghsX9CKghMvyYjBU/arcgis/rest/services/Ky_Level_III_IV_Ecoregions_WM_gdb/FeatureServer/0', visible: false, opacity: 0.8, group: 'reference', props: ECOREGION_PROPS },
  { id: 'priority',  title: 'KDOW priority watersheds',          kind: 'portal',   itemId: '387c8aaf15e148b88aef828710f09e80', visible: false, opacity: 0.6, group: 'reference' },
  { id: '305bStreams',  title: 'KDOW 305(b) impaired streams (2024)',       kind: 'feature',  url: 'https://services3.arcgis.com/ghsX9CKghMvyYjBU/ArcGIS/rest/services/Ky_DOW_2024_Integrated_Report_305b_Assessed_Streams_WM_gdb/FeatureServer/0', visible: false, group: 'reference' },
  { id: '305bBodies',   title: 'KDOW 305(b) impaired water bodies (2024)',       kind: 'feature',  url: 'https://services3.arcgis.com/ghsX9CKghMvyYjBU/ArcGIS/rest/services/Ky_DOW_2024_Integrated_Report_305b_Assessed_Waterbodies_WM/FeatureServer/0', visible: false, group: 'reference' },
  { id: 'wris_ww',   title: 'WRIS wastewater facilities',        kind: 'map-image',  url: 'https://kygisserver.ky.gov/arcgis/rest/services/WGS84WM_Services/Ky_Wastewater_WGS84WM/MapServer', visible: false, group: 'reference' },
  // --- on by default ---
  { id: 'basins',    title: 'River basins (HUC-6)',              kind: 'feature',  url: 'https://kgs.uky.edu/arcgis/rest/services/WaterWatch/WWKYMainBasins/MapServer/0', visible: true, group: 'base' },
  { id: 'counties',  title: 'Counties',                          kind: 'geojson',  url: '/data/ky_counties.geojson', visible: true, group: 'base' },
  { id: 'streams',   title: 'Streams (NHD 1:100k)',              kind: 'feature',  url: 'https://services3.arcgis.com/ghsX9CKghMvyYjBU/ArcGIS/rest/services/Ky_DOW_100K_NHD_Stream_Order_WM_gdb/FeatureServer/', visible: true, group: 'base' },
];