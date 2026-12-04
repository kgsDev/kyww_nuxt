// utils/resultsColumns.ts
// Column definitions for the tables on /results (rendered by <ResultsDataTable>, also used
// as CSV headers). Units appear under each header and in the CSV column names.

export interface ResultsColumn {
  key: string;
  label: string;
  unit?: string;                       // shown under the label and in the CSV header
  kind?: 'text' | 'int' | 'dec1' | 'dec2' | 'date' | 'site' | 'huc' | 'grade';
  filter?: 'text' | 'select';
  first?: 'asc' | 'desc';              // direction of the first click (numbers default to 'desc')
  flag?: (row: any) => boolean;        // highlight the cell (e.g. a notable result)
  muted?: boolean;                     // grey text (secondary columns)
  sortKey?: string;                    // sort by another field (grades sort by their score)
}

export interface NotableThresholds { phLow: number; phHigh: number; doLow: number; condHigh: number; ecoliHigh: number }

const locationCols = (filters = true): ResultsColumn[] => [
  { key: 'site_id', label: 'Site', kind: 'site', filter: filters ? 'text' : undefined, first: 'asc' },
  { key: 'stream_name', label: 'Stream', filter: filters ? 'text' : undefined },
  { key: 'basin', label: 'Basin', filter: filters ? 'select' : undefined, muted: true },
  { key: 'county', label: 'County', filter: filters ? 'select' : undefined, muted: true },
];

/** Parameter value + QI columns. `t` adds notable-result highlighting (per-visit table). */
const paramCols = (t?: NotableThresholds): ResultsColumn[] => [
  { key: 'ph', label: 'pH', unit: 'SU', kind: 'dec2', flag: t && (r => r.ph != null && (r.ph <= t.phLow || r.ph >= t.phHigh)) },
  { key: 'ph_qi', label: 'pH QI', kind: 'int', muted: true },
  { key: 'do', label: 'DO', unit: 'mg/L', kind: 'dec1', flag: t && (r => r.do != null && r.do <= t.doLow) },
  { key: 'do_qi', label: 'DO QI', kind: 'int', muted: true },
  { key: 'cond', label: 'Conductivity', unit: 'µS/cm', kind: 'int', flag: t && (r => r.cond != null && r.cond >= t.condHigh) },
  { key: 'cond_qi', label: 'Cond. QI', kind: 'int', muted: true },
  { key: 'ecoli', label: 'E. coli', unit: 'MPN/100 mL', kind: 'int', flag: t && (r => r.ecoli != null && r.ecoli >= t.ecoliHigh) },
  { key: 'ecoli_qi', label: 'E. coli QI', kind: 'int', muted: true },
  { key: 'wqi', label: 'WQI', kind: 'int' },
  { key: 'wqi_grade', label: 'Grade', kind: 'grade', filter: 'select', sortKey: 'wqi' },
];

/** Site Summaries: one row per site, averages over the period. */
export const siteSummaryColumns = (): ResultsColumn[] => [
  { key: 'rank', label: 'WQI rank', kind: 'int', first: 'asc', muted: true },
  ...locationCols(),
  { key: 'events', label: 'Visits', kind: 'int' },
  ...paramCols().map(c => (c.kind === 'dec2' ? { ...c, kind: 'dec1' as const } : c)),
];

/** Site Event Results: one row per visit, notable values highlighted. */
export const eventColumns = (t: NotableThresholds): ResultsColumn[] => [
  { key: 'date', label: 'Date', kind: 'date', first: 'desc' },
  ...locationCols(),
  ...paramCols(t),
];

export const participationColumns = (head: string, withVolunteers: boolean): ResultsColumn[] => [
  { key: 'name', label: head, filter: 'text' },
  ...(withVolunteers ? [{ key: 'volunteers', label: 'Active volunteers', kind: 'int' as const }] : []),
  { key: 'sites', label: 'Sites', kind: 'int' },
  { key: 'visits', label: 'Chemistry visits', kind: 'int' },
  { key: 'biological_visits', label: 'Biological visits', kind: 'int' },
  { key: 'habitat_visits', label: 'Habitat visits', kind: 'int' },
  { key: 'participant_visits', label: 'Participants', unit: 'adults + youth, per visit', kind: 'int', muted: true },
  { key: 'hours', label: 'Volunteer hours', kind: 'int' },
  { key: 'miles', label: 'Miles driven', kind: 'int' },
];

/** Grades by area. Scores are mean QIs (WQI = mean visit WQI); grades from the rounded score. */
export const areaColumns = (kind: 'huc12' | 'basins' | 'counties'): ResultsColumn[] => [
  { key: 'name', label: kind === 'huc12' ? 'Watershed' : kind === 'basins' ? 'Basin' : 'County', kind: kind === 'huc12' ? 'huc' : 'text', filter: 'text' },
  ...(kind === 'huc12' ? [{ key: 'huc12', label: 'HUC-12', filter: 'text' as const, muted: true }, { key: 'basin', label: 'Basin', filter: 'select' as const, muted: true }] : []),
  { key: 'sites', label: 'Sites', kind: 'int' },
  { key: 'events', label: 'Visits', kind: 'int' },
  { key: 'ph_qi', label: 'pH QI', kind: 'int' }, { key: 'ph_grade', label: 'pH', kind: 'grade', filter: 'select', sortKey: 'ph_qi' },
  { key: 'do_qi', label: 'DO QI', kind: 'int' }, { key: 'do_grade', label: 'DO', kind: 'grade', filter: 'select', sortKey: 'do_qi' },
  { key: 'cond_qi', label: 'Cond. QI', kind: 'int' }, { key: 'cond_grade', label: 'Cond.', kind: 'grade', filter: 'select', sortKey: 'cond_qi' },
  { key: 'ecoli_qi', label: 'E. coli QI', kind: 'int' }, { key: 'ecoli_grade', label: 'E. coli', kind: 'grade', filter: 'select', sortKey: 'ecoli_qi' },
  { key: 'wqi', label: 'WQI', kind: 'int' }, { key: 'wqi_grade', label: 'WQI grade', kind: 'grade', filter: 'select', sortKey: 'wqi' },
];

/** True if any of a visit's values meets a notable threshold. */
export const isNotableVisit = (r: any, t: NotableThresholds) =>
  (r.ph != null && (r.ph <= t.phLow || r.ph >= t.phHigh)) ||
  (r.do != null && r.do <= t.doLow) ||
  (r.cond != null && r.cond >= t.condHigh) ||
  (r.ecoli != null && r.ecoli >= t.ecoliHigh);
