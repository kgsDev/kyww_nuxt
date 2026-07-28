// server/api/hub-sampler-counts.ts
// Returns a simple { [hub_id]: count } map of samplers assigned to each hub,
// via sampler_data.hub_id. No PII is exposed — counts only.
//
//   GET /api/hub-sampler-counts            → active samplers only (default)
//   GET /api/hub-sampler-counts?active=false → every sampler_data row
//
// Uses the same postgres + getDbConfig() pattern as recognition.ts / wwky-data.ts.

interface CacheEntry { data: Record<string, number>; ts: number }
const cache = new Map<string, CacheEntry>();
const CACHE_TTL = 5 * 60 * 1000; // 5 min — hub rosters change slowly

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const activeOnly = String(query.active ?? 'true') !== 'false';

  const cacheKey = activeOnly ? 'active' : 'all';
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.ts < CACHE_TTL) return hit.data;

  const { default: postgres } = await import('postgres');
  const sql = postgres(getDbConfig());

  try {
    const rows = activeOnly
      ? await sql`
          SELECT hub_id, COUNT(*)::int AS c
          FROM public.sampler_data
          WHERE hub_id IS NOT NULL AND status = 'active'
          GROUP BY hub_id
        `
      : await sql`
          SELECT hub_id, COUNT(*)::int AS c
          FROM public.sampler_data
          WHERE hub_id IS NOT NULL
          GROUP BY hub_id
        `;

    const map: Record<string, number> = {};
    for (const r of rows as any[]) map[r.hub_id] = Number(r.c);

    cache.set(cacheKey, { data: map, ts: Date.now() });
    return map;
  } catch (err: any) {
    console.error('hub-sampler-counts error:', err);
    throw createError({ statusCode: 500, statusMessage: 'Failed to load hub sampler counts: ' + err.message });
  } finally {
    await sql.end();
  }
});