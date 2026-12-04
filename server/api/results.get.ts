// server/api/results.get.ts
// PUBLIC, anonymized water-quality results for the results map / PDF report.
//   GET /api/results?from=YYYY-MM-DD&to=YYYY-MM-DD&months=5,6,7&minSamples=1
// - from/to inclusive, both optional (= all time). months filters calendar months across years.
// - minSamples: minimum WQI-scored visits for a site to be ranked in best/worst 10.
//
// Scoring lives in Postgres (kyww_sample_scores); this endpoint only averages and ranks.
// Nothing volunteer-identifying leaves this handler: no names, ids, emails, site descriptions
// or free-text observations. Volunteer counts are aggregated server-side.

import { gradeOf } from '../../utils/resultsGrades';

interface CacheEntry { data: any; ts: number }
const cache = new Map<string, CacheEntry>();
const CACHE_TTL = 15 * 60 * 1000;

// Notable-result thresholds (colleague's remit). Inclusive.
const NOTABLE = { phLow: 6, phHigh: 9, doLow: 4, condHigh: 1000, ecoliHigh: 5000 };

const PARAMS = ['ph', 'do', 'cond', 'ecoli'] as const;
type Param = typeof PARAMS[number];
const MEAS: Record<Param, string> = { ph: 'ph', do: 'do_mgl', cond: 'cond', ecoli: 'ecoli' };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** postgres.js returns DATE columns as JS Dates (UTC midnight); send plain YYYY-MM-DD. */
const ymd = (d: any) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d).slice(0, 10) : null);

const cls = (g: string | null) => (g ? g[0] : 'NA'); // 'B+' -> 'B' for map symbology
const r1 = (v: number | null) => (v == null ? null : Math.round(v * 10) / 10);

const num = (v: any) => (v == null ? null : Number(v));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Average measurements, QIs and WQI over a group of scored samples (spreadsheet method:
 *  mean of per-sample QIs). Grades come from the rounded score that is displayed, so a table
 *  never shows e.g. "55 C" (the sheet grades the unrounded mean; differs only at .5 edges). */
function summarize(rows: any[]) {
  const out: Record<string, any> = { events: rows.length };
  for (const p of PARAMS) {
    const meas = rows.map(r => num(r[MEAS[p]])).filter((v): v is number => v != null);
    const qis = rows.map(r => num(r[`${p}_qi`])).filter((v): v is number => v != null);
    const qi = mean(qis);
    out[`${p}_n`] = qis.length;
    out[p] = r1(mean(meas));
    const qr = qi == null ? null : Math.round(qi);
    out[`${p}_qi`] = qr;
    out[`${p}_grade`] = gradeOf(qr);
    out[`${p}_cls`] = cls(gradeOf(qr));
  }
  const w = rows.map(r => num(r.wqi)).filter((v): v is number => v != null);
  const wqi = mean(w);
  out.wqi_n = w.length;
  out.wqi_raw = wqi; // unrounded, for ranking ties
  out.wqi = wqi == null ? null : Math.round(wqi);
  out.wqi_grade = gradeOf(out.wqi);
  out.wqi_cls = cls(out.wqi_grade);
  return out;
}

function groupBy<T>(rows: T[], key: (r: T) => string | null | undefined) {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return m;
}

const basinOf = (r: any) => (r.basin || '').trim() || null;
const countyOf = (r: any) => (r.county || '').trim() || null;

export default defineEventHandler(async (event) => {
  const q = getQuery(event);
  const from = DATE_RE.test(String(q.from || '')) ? String(q.from) : null;
  const to = DATE_RE.test(String(q.to || '')) ? String(q.to) : null;
  const months = String(q.months || '')
    .split(',').map(s => parseInt(s, 10)).filter(n => n >= 1 && n <= 12);
  const monthsArr = months.length ? [...new Set(months)].sort((a, b) => a - b) : null;
  const minSamples = Math.max(1, Math.min(parseInt(String(q.minSamples || '1'), 10) || 1, 50));

  const cacheKey = JSON.stringify([from, to, monthsArr, minSamples]);
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.ts < CACHE_TTL) return hit.data;

  const { default: postgres } = await import('postgres');
  const sql = postgres(getDbConfig());

  try {
    // Postgres array literal ("{5,6,7}") cast with ::int[]. Values are already validated 1-12.
    const monthsParam = monthsArr ? `{${monthsArr.join(',')}}` : null;

    // ---- 1. Scored chemistry samples -------------------------------------------------
    const scored = await sql`
      SELECT * FROM public.kyww_sample_scores(
        ${from}::date, ${to}::date, ${monthsParam}::int[])
    `;

    // ---- 2. Participation (all three sample types) ------------------------------------
    // Same period filter applied inside each single-table SELECT ("date" is unambiguous).
    let where = sql`WHERE wwky_id IS NOT NULL`;
    if (from) where = sql`${where} AND "date"::date >= ${from}::date`;
    if (to) where = sql`${where} AND "date"::date <= ${to}::date`;
    if (monthsParam) where = sql`${where} AND EXTRACT(MONTH FROM "date")::int = ANY(${monthsParam}::int[])`;

    const events = await sql`
      WITH ev AS (
        SELECT 'stream'::text AS t, wwky_id, total_volunteer_minutes AS mins, miles_driven AS miles,
               participants_adults AS adults, participants_youth AS youth
          FROM public.base_samples ${where}
        UNION ALL
        SELECT 'biological', wwky_id, total_volunteer_minutes, miles_driven, participants_adults, participants_youth
          FROM public.biological_samples ${where}
        UNION ALL
        SELECT 'habitat', wwky_id, total_volunteer_minutes, miles_driven, participants_adults, participants_youth
          FROM public.habitat_samples ${where}
      )
      SELECT ev.*, s.wwkybasin AS basin, s.county
      FROM ev JOIN public.wwky_sites s ON s.wwkyid_pk = ev.wwky_id
    `;

    // Lead sampler + additional samplers (join tables). UUIDs never leave the server.
    const people = await sql`
      WITH b AS (SELECT id, wwky_id, volunteer_id FROM public.base_samples ${where}),
           g AS (SELECT id, wwky_id, volunteer_id FROM public.biological_samples ${where}),
           h AS (SELECT id, wwky_id, volunteer_id FROM public.habitat_samples ${where}),
           p AS (
             SELECT wwky_id, volunteer_id AS uid FROM b
             UNION SELECT wwky_id, volunteer_id FROM g
             UNION SELECT wwky_id, volunteer_id FROM h
             UNION SELECT b.wwky_id, j.directus_users_id FROM b
                     JOIN public.base_samples_directus_users j ON j.base_samples_id = b.id
             UNION SELECT g.wwky_id, j.directus_users_id FROM g
                     JOIN public.biological_samples_directus_users j ON j.biological_samples_id = g.id
             UNION SELECT h.wwky_id, j.directus_users_id FROM h
                     JOIN public.habitat_samples_directus_users j ON j.habitat_samples_id = h.id
           )
      SELECT p.uid::text AS uid, s.wwkybasin AS basin, s.county
      FROM p JOIN public.wwky_sites s ON s.wwkyid_pk = p.wwky_id
      WHERE p.uid IS NOT NULL
    `;

    // ---- 3. Aggregate scores ---------------------------------------------------------
    const bySite = groupBy(scored as any[], r => String(r.site_id));
    const siteAgg = [...bySite.entries()].map(([id, rows]) => {
      const f = rows[0];
      return {
        site_id: Number(id),
        stream_name: f.stream_name || `Site ${id}`,
        basin: basinOf(f), county: countyOf(f),
        huc12: f.huc12, huc12_name: f.huc12_name,
        lon: num(f.lon), lat: num(f.lat),
        ...summarize(rows),
      };
    });

    const hucAgg = [...groupBy(scored as any[], r => r.huc12).entries()].map(([huc12, rows]) => ({
      huc12, huc12_name: rows[0].huc12_name, basin: basinOf(rows[0]),
      sites: new Set(rows.map(r => r.site_id)).size, ...summarize(rows),
    }));
    const basinAgg = [...groupBy(scored as any[], basinOf).entries()].map(([basin, rows]) => ({
      basin, sites: new Set(rows.map(r => r.site_id)).size, ...summarize(rows),
    }));
    const countyAgg = [...groupBy(scored as any[], countyOf).entries()].map(([county, rows]) => ({
      county, sites: new Set(rows.map(r => r.site_id)).size, ...summarize(rows),
    }));

    // Statewide "average watershed grade" per parameter (mean of HUC-12 QI averages), as in the report.
    const statewide: Record<string, any> = {};
    for (const p of [...PARAMS, 'wqi'] as const) {
      const key = p === 'wqi' ? 'wqi_raw' : `${p}_qi`;
      const vals = hucAgg.map(h => num((h as any)[key])).filter((v): v is number => v != null);
      const m = mean(vals);
      const hucVals = hucAgg.filter(h => (h as any)[key] != null);
      const sortH = [...hucVals].sort((a: any, b: any) => a[key] - b[key]);
      statewide[p] = {
        hucMean: m == null ? null : Math.round(m), grade: gradeOf(m == null ? null : Math.round(m)),
        fGrades: hucVals.filter((h: any) => gradeOf(Math.round(h[key])) === 'F').map((h: any) => ({ huc12: h.huc12, name: h.huc12_name, basin: h.basin })),
        lowest: sortH.slice(0, 3).map((h: any) => ({ huc12: h.huc12, name: h.huc12_name, basin: h.basin, grade: gradeOf(Math.round(h[key])) })),
        highest: sortH.slice(-3).reverse().map((h: any) => ({ huc12: h.huc12, name: h.huc12_name, basin: h.basin, grade: gradeOf(Math.round(h[key])) })),
      };
    }

    // ---- 4. Best / worst 10 sites by mean WQI (ties: more scored visits first) --------
    const rankable = siteAgg.filter(s => s.wqi_n >= minSamples && s.wqi_raw != null);
    const strip = ({ wqi_raw, lon, lat, ...rest }: any) => rest;
    const best10 = [...rankable].sort((a, b) => b.wqi_raw! - a.wqi_raw! || b.wqi_n - a.wqi_n).slice(0, 10).map(strip);
    const worst10 = [...rankable].sort((a, b) => a.wqi_raw! - b.wqi_raw! || b.wqi_n - a.wqi_n).slice(0, 10).map(strip);
    // Flag a tie straddling the 10th place so the UI can say so.
    const tieNote = (list: any[], sorted: any[]) => {
      const last = list[list.length - 1];
      return last ? sorted.filter(s => s.wqi === last.wqi).length > list.filter(s => s.wqi === last.wqi).length : false;
    };
    const tiesAtCutoff = {
      best: tieNote(best10, rankable),
      worst: tieNote(worst10, rankable),
    };

    // ---- 5. Notable results ----------------------------------------------------------
    const siteRef = (r: any) => ({
      site_id: r.site_id, stream_name: r.stream_name || `Site ${r.site_id}`,
      basin: basinOf(r), county: countyOf(r),
    });
    const rows = scored as any[];
    const notable = {
      thresholds: NOTABLE,
      ph: rows.filter(r => r.ph != null && (num(r.ph)! <= NOTABLE.phLow || num(r.ph)! >= NOTABLE.phHigh))
        .map(r => ({ ...siteRef(r), date: ymd(r.sample_date), value: num(r.ph) }))
        .sort((a, b) => a.value! - b.value!),
      do: [...groupBy(rows.filter(r => r.do_mgl != null && num(r.do_mgl)! <= NOTABLE.doLow), r => String(r.site_id)).values()]
        .map(rs => ({ ...siteRef(rs[0]), frequency: rs.length, min: Math.min(...rs.map(r => num(r.do_mgl)!)) }))
        .sort((a, b) => (a.basin || '').localeCompare(b.basin || '') || (a.county || '').localeCompare(b.county || '')),
      cond: rows.filter(r => r.cond != null && num(r.cond)! >= NOTABLE.condHigh)
        .map(r => ({ ...siteRef(r), date: ymd(r.sample_date), value: num(r.cond) }))
        .sort((a, b) => b.value! - a.value!),
      ecoli: rows.filter(r => r.ecoli != null && num(r.ecoli)! >= NOTABLE.ecoliHigh)
        .map(r => ({ ...siteRef(r), date: ymd(r.sample_date), value: num(r.ecoli) }))
        .sort((a, b) => b.value! - a.value!),
    };

    // ---- 6. Participation summaries --------------------------------------------------
    const ev = events as any[];
    const sumBy = (xs: any[], f: (r: any) => number | null) => xs.reduce((a, r) => a + (f(r) ?? 0), 0);
    const participationFor = (keyFn: (r: any) => string | null) => {
      const evG = groupBy(ev, keyFn);
      const pplG = groupBy(people as any[], keyFn);
      return [...evG.entries()].map(([k, rs]) => {
        const stream = rs.filter(r => r.t === 'stream');
        return {
          name: k,
          volunteers: new Set((pplG.get(k) || []).map(p => p.uid)).size,
          sites: new Set(stream.map(r => r.wwky_id)).size,
          visits: stream.length,
          biological_visits: rs.filter(r => r.t === 'biological').length,
          habitat_visits: rs.filter(r => r.t === 'habitat').length,
          participant_visits: sumBy(rs, r => num(r.adults)) + sumBy(rs, r => num(r.youth)),
          hours: Math.round(sumBy(rs, r => num(r.mins)) / 60),
          miles: sumBy(rs, r => num(r.miles)),
        };
      }).sort((a, b) => a.name.localeCompare(b.name));
    };
    const byType = (t: string) => ev.filter(r => r.t === t);
    const totals = {
      volunteers: new Set((people as any[]).map(p => p.uid)).size,
      sites: new Set(byType('stream').map(r => r.wwky_id)).size,
      visits: byType('stream').length,
      biological_visits: byType('biological').length,
      habitat_visits: byType('habitat').length,
      hours: Math.round(sumBy(ev, r => num(r.mins)) / 60),
      miles: sumBy(ev, r => num(r.miles)),
      hours_by_type: Object.fromEntries(['stream', 'biological', 'habitat'].map(t => [t, Math.round(sumBy(byType(t), r => num(r.mins)) / 60)])),
      miles_by_type: Object.fromEntries(['stream', 'biological', 'habitat'].map(t => [t, sumBy(byType(t), r => num(r.miles))])),
    };

    const hucEvents = hucAgg.map(h => h.events);
    const data = {
      query: { from, to, months: monthsArr, minSamples },
      generated: new Date().toISOString(),
      overview: {
        sites: siteAgg.length,
        visits: rows.length,
        visitsPerSite: siteAgg.length ? r1(rows.length / siteAgg.length) : null,
        hucs: hucAgg.length,
        hucEventsMin: hucEvents.length ? Math.min(...hucEvents) : null,
        hucEventsMax: hucEvents.length ? Math.max(...hucEvents) : null,
        mostSampledHucs: [...hucAgg].sort((a, b) => b.events - a.events).slice(0, 6)
          .map(h => ({ huc12: h.huc12, name: h.huc12_name, basin: h.basin, events: h.events })),
        sitesMissingHuc: siteAgg.filter(s => !s.huc12).length,
        statewide,
      },
      sites: {
        type: 'FeatureCollection',
        features: siteAgg.filter(s => s.lon != null && s.lat != null).map(({ lon, lat, wqi_raw, ...p }) => ({
          type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: [lon, lat] },
        })),
      },
      huc12: hucAgg.map(({ wqi_raw, ...h }) => h),
      basins: basinAgg.map(({ wqi_raw, ...b }) => b).sort((a, b) => a.basin.localeCompare(b.basin)),
      counties: countyAgg.map(({ wqi_raw, ...c }) => c).sort((a, b) => a.county.localeCompare(b.county)),
      best10, worst10, tiesAtCutoff,
      notable,
      // Per-visit values + QIs for the quality-curve charts (no volunteer data). bg = Bluegrass bioregion.
      visits: {
        fields: ['site_id', 'date', 'ph', 'ph_qi', 'do', 'do_qi', 'cond', 'cond_qi', 'ecoli', 'ecoli_qi', 'wqi', 'bg'],
        rows: rows.map(r => [
          r.site_id, ymd(r.sample_date),
          num(r.ph), r.ph_qi, num(r.do_mgl), r.do_qi, num(r.cond), r.cond_qi, num(r.ecoli), r.ecoli_qi,
          r.wqi, r.bioregion === 'BG' ? 1 : 0,
        ]),
      },
      participation: {
        totals,
        byBasin: participationFor(basinOf),
        byCounty: participationFor(countyOf),
      },
    };

    cache.set(cacheKey, { data, ts: Date.now() });
    return data;
  } catch (err: any) {
    console.error('results API error:', err);
    throw createError({ statusCode: 500, statusMessage: 'Results query failed: ' + err.message });
  } finally {
    await sql.end();
  }
});
