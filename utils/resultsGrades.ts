// utils/resultsGrades.ts
// Grade cutoffs and QI curve breakpoints shared by the server API, the results page charts and
// the PDF. The scoring itself is done in Postgres (db/kyww_results_scoring.sql); these copies
// are for grading averages and for drawing the curves. Keep them in sync with the SQL.

export type GradeClass = 'A' | 'B' | 'C' | 'D' | 'F';

/** Full grade (A+ … F) for a 0–100 score. Same cutoffs as kyww_grade() in SQL. */
export function gradeOf(score: number | null | undefined): string | null {
  if (score == null || Number.isNaN(score)) return null;
  if (score >= 95) return 'A+'; if (score >= 85) return 'A'; if (score >= 80) return 'A-';
  if (score >= 75) return 'B+'; if (score >= 65) return 'B'; if (score >= 60) return 'B-';
  if (score >= 55) return 'C+'; if (score >= 45) return 'C'; if (score >= 40) return 'C-';
  if (score >= 35) return 'D+'; if (score >= 25) return 'D'; if (score >= 20) return 'D-';
  return 'F';
}

/** Letter class for symbology: 'B+' → 'B', null → 'NA'. */
export const gradeClassOf = (score: number | null | undefined) => gradeOf(score)?.[0] ?? 'NA';

/** Score ranges of each letter class (lower bound inclusive). */
export const GRADE_BANDS: { cls: GradeClass; from: number; to: number }[] = [
  { cls: 'F', from: 0,  to: 20 },
  { cls: 'D', from: 20, to: 40 },
  { cls: 'C', from: 40, to: 60 },
  { cls: 'B', from: 60, to: 80 },
  { cls: 'A', from: 80, to: 100 },
];

/** QI curve breakpoints [measurement, QI], ascending by measurement. Mirrors the SQL functions. */
export const QI_CURVES = {
  ph:      [[4, 0], [5, 20], [6, 40], [6.25, 60], [6.5, 80], [7, 100], [8, 100], [8.5, 80], [8.75, 60], [9, 40], [10, 20], [11, 0]],
  do:      [[0, 0], [3, 20], [4, 40], [5, 60], [6, 80], [15, 100]],
  condBG:  [[0, 100], [300, 80], [500, 60], [650, 40], [800, 20], [1500, 0]],
  condOther: [[0, 100], [100, 80], [300, 60], [500, 40], [800, 20], [1500, 0]],
  ecoli:   [[0, 100], [130, 80], [240, 60], [700, 40], [2400, 20], [24000, 0]],
} as const;

/** Regulatory reference lines drawn on the curve charts (from the WQI sheet). QI value + label. */
export const QI_REFERENCE_LINES: Record<string, { qi: number; label: string; color: string }[]> = {
  ph:    [{ qi: 40, label: 'Aquatic habitat', color: '#dc2626' }],
  do:    [{ qi: 60, label: 'Aquatic habitat, 24 hours', color: '#111827' },
          { qi: 40, label: 'Aquatic habitat, instant', color: '#dc2626' }],
  cond:  [],
  ecoli: [{ qi: 80, label: 'Swimming, 5 in 30 days', color: '#111827' },
          { qi: 60, label: 'Swimming, instant', color: '#dc2626' }],
};

/**
 * Measurement ranges that fall in each letter class, derived from the curve breakpoints
 * (every class boundary – 20/40/60/80 – is a breakpoint). Used for shading charts that are
 * plotted in measurement units (e.g. the site page time-series chart).
 */
export function measurementBands(curve: readonly (readonly [number, number])[]) {
  const out: { from: number; to: number; cls: GradeClass }[] = [];
  for (let i = 0; i < curve.length - 1; i++) {
    const [x0, q0] = curve[i]; const [x1, q1] = curve[i + 1];
    const qMid = (q0 + q1) / 2;
    const cls = gradeClassOf(qMid === 100 ? 100 : qMid) as GradeClass;
    const last = out[out.length - 1];
    if (last && last.cls === cls && last.to === x0) last.to = x1;
    else out.push({ from: x0, to: x1, cls });
  }
  out[0].from = -Infinity;
  out[out.length - 1].to = Infinity;
  return out;
}
