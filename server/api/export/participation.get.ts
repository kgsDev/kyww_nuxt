// server/api/export/participation.get.ts
// ADMIN-ONLY CSV export: sampler participation over a date range (has PII).
//   GET /api/export/participation?from=YYYY-MM-DD&to=YYYY-MM-DD
// `from`/`to` inclusive (SQL uses < to+1 day); both optional = all time.
//
// The caller is verified against Directus /users/me using their own token
// (Authorization header preferred, auth cookie fallback). Only DEVADMIN /
// WWKYADMIN roles, or FULLADMIN / WWKYADMIN policies, may download.

import { getApiConfig } from '../../utils/config';

const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const toCsv = (headers: string[], rows: any[][]) =>
  [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\r\n');

const nextDay = (d: string) => new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10);

async function requireAdmin(event: any, config: ReturnType<typeof getApiConfig>) {
  // 1) Prefer a bearer token sent explicitly by the client (auto-refreshed).
  let token: string | null = null;
  const auth = getHeader(event, 'authorization');
  if (auth?.startsWith('Bearer ')) token = auth.slice(7);

  // 2) Fall back to the Directus auth cookie (JSON blob or "Bearer x").
  if (!token) {
    const cookies = parseCookies(event);
    const raw = cookies['directus-auth'] || cookies['directus_session_token'];
    if (raw) {
      try { token = JSON.parse(raw)?.access_token ?? null; }
      catch { token = raw.replace(/^Bearer\s+/, ''); }
    }
  }
  if (!token) throw createError({ statusCode: 401, statusMessage: 'Authentication required' });

  const meRes = await fetch(`${config.public.directusUrl}/users/me?fields=id,role,policies.policy`, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  if (!meRes.ok) throw createError({ statusCode: 401, statusMessage: 'Invalid or expired session' });
  const me = (await meRes.json()).data;

  const rc = useRuntimeConfig();
  const adminRoles = [rc.public.DEVADMIN_ROLE_ID, rc.public.WWKYADMIN_ROLE_ID].filter(Boolean);
  const adminPolicies = [rc.public.FULLADMIN_POLICY_ID, rc.public.WWKYADMIN_POLICY_ID].filter(Boolean);

  const roleOk = adminRoles.includes(me.role);
  const policyOk = Array.isArray(me.policies) && me.policies.some((p: any) => adminPolicies.includes(p.policy));
  if (!roleOk && !policyOk) throw createError({ statusCode: 403, statusMessage: 'Admin access required' });
  return me;
}

export default defineEventHandler(async (event) => {
  const config = getApiConfig();
  await requireAdmin(event, config); // throws 401/403 if not an admin

  const q = getQuery(event);
  const from = q.from ? String(q.from) : null;
  const to = q.to ? String(q.to) : null;
  const toExcl = to ? nextDay(to) : null;

  const { default: postgres } = await import('postgres');
  const sql = postgres(getDbConfig());

  try {
    // Shared date filter injected into each subquery ("date" is unambiguous
    // inside each — only one table per SELECT).
    let where = sql`WHERE 1=1`;
    if (from)   where = sql`${where} AND date >= ${from}`;
    if (toExcl) where = sql`${where} AND date <  ${toExcl}`;

    const rows = await sql`
      WITH samples AS (
        SELECT volunteer_id, wwky_id, 'stream'::text     AS sample_type FROM public.base_samples       ${where}
        UNION ALL
        SELECT volunteer_id, wwky_id, 'biological'::text AS sample_type FROM public.biological_samples ${where}
        UNION ALL
        SELECT volunteer_id, wwky_id, 'habitat'::text    AS sample_type FROM public.habitat_samples    ${where}
      )
      SELECT
        u.last_name,
        u.first_name,
        u.email,
        h."Description"                                            AS hub,
        COUNT(DISTINCT s.wwky_id)                                  AS distinct_sites,
        COUNT(*)                                                   AS total_samples,
        COUNT(*) FILTER (WHERE s.sample_type = 'stream')          AS stream_samples,
        COUNT(*) FILTER (WHERE s.sample_type = 'biological')      AS biological_samples,
        COUNT(*) FILTER (WHERE s.sample_type = 'habitat')         AS habitat_samples
      FROM samples s
      JOIN public.directus_users u ON u.id = s.volunteer_id
      LEFT JOIN public.sampler_data sd ON sd.user_id = u.id
      LEFT JOIN public.wwky_hubs   h  ON h.hub_id   = sd.hub_id
      GROUP BY u.id, u.last_name, u.first_name, u.email, h."Description"
      ORDER BY u.last_name, u.first_name
    `;

    const headers = [
      'last_name', 'first_name', 'email', 'hub',
      'distinct_sites', 'total_samples',
      'stream_samples', 'biological_samples', 'habitat_samples',
    ];
    const body = (rows as any[]).map(r => [
      r.last_name, r.first_name, r.email, r.hub,
      r.distinct_sites, r.total_samples,
      r.stream_samples, r.biological_samples, r.habitat_samples,
    ]);

    const stamp = `${from || 'all'}_${to || 'all'}`;
    setHeader(event, 'Content-Type', 'text/csv; charset=utf-8');
    setHeader(event, 'Content-Disposition', `attachment; filename="wwky_participation_${stamp}.csv"`);
    return toCsv(headers, body);
  } catch (err: any) {
    if (err?.statusCode) throw err; // preserve 401/403
    console.error('participation export error:', err);
    throw createError({ statusCode: 500, statusMessage: 'Export failed: ' + err.message });
  } finally {
    await sql.end();
  }
});