// server/api/export/public-samples.get.ts
// Public CSV export of sample results with site + basin + county + lat/lon. No PII.
//   GET /api/export/public-samples?type=stream|biological|habitat&from=&to=[&site=]
// `type` defaults to stream. `from`/`to` inclusive (SQL uses < to+1 day),
// both optional = all time. `site` optional = one site's rows.
//
// All three types share the same trailing site block so headers line up:
//   ... site_id, site_description, stream_name, wwkybasin, wwkybasin_id, county, latitude, longitude
// stream -> curated columns incl. decoded lookup text (rainfall/weather/flow).
// biological / habitat -> every scientific column (dynamic), participant +
//   internal columns stripped, site block appended.

import { getApiConfig } from '../../utils/config';

const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const toCsv = (headers: string[], rows: any[][]) =>
  [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\r\n');

const nextDay = (d: string) => new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10);
const asDate = (v: any) => (v ? new Date(v).toISOString().slice(0, 10) : '');

// biological/habitat: columns to drop before export.
const DENY = new Set([
  // internal / PII
  'volunteer_id', 'user_created', 'user_updated', 'other_samplers', 'sort',
  // replaced by the aliased site block below
  'wwky_id',
  // participant-effort data (removed per request)
  'participants_adults', 'participants_youth', 'total_volunteer_minutes', 'miles_driven',
  // submission metadata (kept lean to mirror the stream file)
  'date_created', 'date_updated', 'photos_added', 'form_added',
]);
// Site columns are pulled to the end, in this order, to match the stream file.
const SITE_BLOCK = ['site_id', 'site_description', 'stream_name', 'wwkybasin', 'wwkybasin_id', 'county', 'latitude', 'longitude'];
// Renamed so id/date align with the stream file's sample_id/sample_date.
const RENAME: Record<string, string> = { id: 'sample_id', date: 'sample_date' };

const DYNAMIC_TABLES: Record<string, string> = {
  biological: 'biological_samples',
  habitat: 'habitat_samples',
};

export default defineEventHandler(async (event) => {
  const q = getQuery(event);
  const type = ['stream', 'biological', 'habitat'].includes(String(q.type)) ? String(q.type) : 'stream';
  const from = q.from ? String(q.from) : null;
  const to = q.to ? String(q.to) : null;
  const toExcl = to ? nextDay(to) : null;
  const site = q.site ? String(q.site) : null;

  const { default: postgres } = await import('postgres');
  const sql = postgres(getDbConfig());

  try {
    let headers: string[];
    let body: any[][];

    if (type === 'stream') {
      // Curated stream columns, with lookup tables decoding the stored codes.
      let query = sql`
        SELECT
          b.id                  AS sample_id,
          b.date                AS sample_date,
          b.water_temperature,
          b."pH",
          b.dissolved_oxygen,
          b.conductivity,
          b.bacteria_avg_ecoli_cfu,
          b.turbidity,
          b.transparency_tube_measure,
          b.rainfall_amount,
          b.current_weather,
          b.stream_flow_visual,
          r.rainfall_amount     AS rainfall_lookup_text,
          cw.current_weather    AS weather_lookup_text,
          sf.stream_flow_visual AS flow_lookup_text,
          s.wwkyid_pk           AS site_id,
          s.description         AS site_description,
          s.stream_name,
          s.wwkybasin,
          s.wwkybasin_id,
          s.county,
          CASE WHEN s.wkb_geometry IS NOT NULL THEN ST_Y(s.wkb_geometry) ELSE s.latitude  END AS latitude,
          CASE WHEN s.wkb_geometry IS NOT NULL THEN ST_X(s.wkb_geometry) ELSE s.longitude END AS longitude
        FROM public.base_samples b
        JOIN public.wwky_sites s ON b.wwky_id = s.wwkyid_pk
        LEFT JOIN public.lu_rainfall           r  ON b.rainfall_amount    = r.id
        LEFT JOIN public.lu_current_weather    cw ON b.current_weather    = cw.id
        LEFT JOIN public.lu_stream_flow_visual sf ON b.stream_flow_visual = sf.id
        WHERE (s.wkb_geometry IS NOT NULL OR (s.latitude IS NOT NULL AND s.longitude IS NOT NULL))
      `;
      if (from)   query = sql`${query} AND b.date >= ${from}`;
      if (toExcl) query = sql`${query} AND b.date <  ${toExcl}`;
      if (site)   query = sql`${query} AND b.wwky_id = ${site}`;
      query = sql`${query} ORDER BY b.date`;
      const rows = await query as any[];

      headers = [
        'sample_id', 'sample_date',
        'water_temperature', 'pH', 'dissolved_oxygen', 'conductivity',
        'bacteria_avg_ecoli_cfu', 'turbidity', 'transparency_tube_measure',
        'rainfall_amount', 'current_weather', 'stream_flow_visual',
        'rainfall_lookup_text', 'weather_lookup_text', 'flow_lookup_text',
        'site_id', 'site_description', 'stream_name',
        'wwkybasin', 'wwkybasin_id', 'county', 'latitude', 'longitude',
      ];
      body = rows.map(r => [
        r.sample_id, asDate(r.sample_date),
        r.water_temperature, r.pH, r.dissolved_oxygen, r.conductivity,
        r.bacteria_avg_ecoli_cfu, r.turbidity, r.transparency_tube_measure,
        r.rainfall_amount, r.current_weather, r.stream_flow_visual,
        r.rainfall_lookup_text, r.weather_lookup_text, r.flow_lookup_text,
        r.site_id, r.site_description, r.stream_name,
        r.wwkybasin, r.wwkybasin_id, r.county, r.latitude, r.longitude,
      ]);
    } else {
      // Biological / habitat: every scientific column + the shared site block.
      const table = DYNAMIC_TABLES[type];
      let query = sql`
        SELECT
          s.*,
          site.wwkyid_pk   AS site_id,
          site.description AS site_description,
          site.stream_name,
          site.wwkybasin,
          site.wwkybasin_id,
          site.county,
          CASE WHEN site.wkb_geometry IS NOT NULL THEN ST_Y(site.wkb_geometry) ELSE site.latitude  END AS latitude,
          CASE WHEN site.wkb_geometry IS NOT NULL THEN ST_X(site.wkb_geometry) ELSE site.longitude END AS longitude
        FROM public.${sql(table)} s
        JOIN public.wwky_sites site ON site.wwkyid_pk = s.wwky_id
        WHERE (site.wkb_geometry IS NOT NULL OR (site.latitude IS NOT NULL AND site.longitude IS NOT NULL))
      `;
      if (from)   query = sql`${query} AND s.date >= ${from}`;
      if (toExcl) query = sql`${query} AND s.date <  ${toExcl}`;
      if (site)   query = sql`${query} AND s.wwky_id = ${site}`;
      query = sql`${query} ORDER BY s.date`;
      const rows = await query as any[];

      if (rows.length === 0) {
        headers = ['sample_id', 'sample_date', ...SITE_BLOCK];
        body = [];
      } else {
        const present = Object.keys(rows[0]).filter(k => !DENY.has(k));
        const lead = ['id', 'date'].filter(k => present.includes(k));           // -> sample_id, sample_date
        const siteKeys = SITE_BLOCK.filter(k => present.includes(k));            // trailing site block
        const domain = present.filter(k => !lead.includes(k) && !SITE_BLOCK.includes(k));
        const ordered = [...lead, ...domain, ...siteKeys];

        headers = ordered.map(k => RENAME[k] ?? k);
        body = rows.map(r => ordered.map(k => (k === 'date' ? asDate(r[k]) : r[k])));
      }
    }

    const stamp = `${from || 'all'}_${to || 'all'}`;
    setHeader(event, 'Content-Type', 'text/csv; charset=utf-8');
    setHeader(event, 'Content-Disposition', `attachment; filename="wwky_${type}_${stamp}.csv"`);
    return toCsv(headers, body);
  } catch (err: any) {
    console.error('public-samples export error:', err);
    throw createError({ statusCode: 500, statusMessage: 'Export failed: ' + err.message });
  } finally {
    await sql.end();
  }
});