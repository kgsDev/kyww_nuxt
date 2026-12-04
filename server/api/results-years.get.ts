// server/api/results-years.get.ts
// Years that have chemistry samples, newest first. Drives the period pickers on /results.
let cached: { years: number[]; ts: number } | null = null;

export default defineEventHandler(async () => {
  if (cached && Date.now() - cached.ts < 60 * 60 * 1000) return cached.years;
  const { default: postgres } = await import('postgres');
  const sql = postgres(getDbConfig());
  try {
    const rows = await sql`
      SELECT DISTINCT EXTRACT(YEAR FROM "date")::int AS y
      FROM public.base_samples
      WHERE "date" >= DATE '1985-01-01' AND "date" < CURRENT_DATE + 1   -- ignore mistyped years
      ORDER BY y DESC`;
    const years = rows.map((r: any) => r.y);
    cached = { years, ts: Date.now() };
    return years;
  } finally {
    await sql.end();
  }
});
