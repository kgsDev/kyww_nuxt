// utils/resultsReport.ts
// Builds a self-contained, printable HTML report (annual-report layout) from /api/results
// data plus map screenshots, and prints it through a hidden iframe (→ "Save as PDF").
import { GRADE_CLASSES, NO_DATA_COLOR, gradeColor } from '~/utils/resultsMapConfig';
import type { ReportCharts } from '~/utils/resultsCharts';

export interface ReportMap { title: string; caption?: string; dataUrl: string; legendTitle: string; showSize?: boolean }

const esc = (v: any) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const n0 = (v: any) => (v == null || v === '' ? '–' : Math.round(Number(v)).toLocaleString());
const n1 = (v: any) => (v == null || v === '' ? '–' : Number(v).toFixed(1));
const n2 = (v: any) => (v == null || v === '' ? '–' : Number(v).toFixed(2));
const date = (v: any) => (v ? String(v).slice(0, 10) : '');
const badge = (grade: string | null | undefined) => grade
  ? `<span class="badge" style="background:${gradeColor(grade[0])}">${esc(grade)}</span>` : '–';
const aAn = (g?: string | null) => (g && /^[AEF]/.test(g) ? 'an' : 'a');

const PARAM_NAMES: Record<string, string> = { ph: 'pH', do: 'Dissolved oxygen', cond: 'Conductivity', ecoli: 'E. coli', wqi: 'WQI' };

function legend(title: string, showSize?: boolean) {
  const items = GRADE_CLASSES.map(g => `<span class="lg"><i style="background:${g.color}"></i>${esc(g.label)}</span>`).join('');
  return `<div class="legend"><b>${esc(title)}</b>${items}<span class="lg"><i style="background:${NO_DATA_COLOR}"></i>Not graded</span>
    ${showSize ? '<span class="lg muted">Bubble size = number of visits</span>' : ''}</div>`;
}

function siteTable(title: string, rows: any[]) {
  if (!rows.length) return '';
  const body = rows.map(r => `<tr>
    <td>${esc(r.site_id)}</td><td>${esc(r.stream_name)}</td><td>${esc(r.basin)}</td><td>${esc(r.county)}</td>
    <td class="r">${esc(r.events)}</td>
    <td class="r">${n1(r.ph)}</td><td class="r">${n0(r.ph_qi)}</td>
    <td class="r">${n1(r.do)}</td><td class="r">${n0(r.do_qi)}</td>
    <td class="r">${n0(r.cond)}</td><td class="r">${n0(r.cond_qi)}</td>
    <td class="r">${n0(r.ecoli)}</td><td class="r">${n0(r.ecoli_qi)}</td>
    <td class="r"><b>${n0(r.wqi)}</b></td><td>${badge(r.wqi_grade)}</td></tr>`).join('');
  return `<h2>${esc(title)}</h2><table class="small"><thead><tr>
    <th>Site</th><th>Stream</th><th>Basin</th><th>County</th><th>Visits</th>
    <th>pH (SU)</th><th>pH QI</th><th>DO (mg/L)</th><th>DO QI</th><th>Cond. (µS/cm)</th><th>Cond. QI</th>
    <th><i>E. coli</i> (MPN)</th><th><i>E. coli</i> QI</th><th>WQI</th><th>Grade</th></tr></thead><tbody>${body}</tbody></table>`;
}

function notableTable(title: string, rows: any[], valueHead: string, value: (r: any) => string, withDate = true) {
  const body = rows.length
    ? rows.map(r => `<tr><td>${esc(r.site_id)}</td><td>${esc(r.stream_name)}</td><td>${esc(r.basin)}</td><td>${esc(r.county)}</td>
        ${withDate ? `<td>${esc(date(r.date))}</td>` : ''}<td class="r">${value(r)}</td></tr>`).join('')
    : `<tr><td colspan="${withDate ? 6 : 5}" class="muted">None in this period.</td></tr>`;
  return `<div class="blk"><h3>${title}</h3><table><thead><tr><th>Site</th><th>Stream</th><th>Basin</th><th>County</th>
    ${withDate ? '<th>Date</th>' : ''}<th>${valueHead}</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

function participationTable(title: string, rows: any[], nameHead: string, withVolunteers: boolean) {
  const body = rows.map(r => `<tr><td>${esc(r.name)}</td>
    ${withVolunteers ? `<td class="r">${n0(r.volunteers)}</td>` : ''}
    <td class="r">${n0(r.sites)}</td><td class="r">${n0(r.visits)}</td>
    <td class="r">${n0(r.biological_visits)}</td><td class="r">${n0(r.habitat_visits)}</td>
    <td class="r">${n0(r.hours)}</td><td class="r">${n0(r.miles)}</td></tr>`).join('');
  return `<h3>${esc(title)}</h3><table><thead><tr><th>${nameHead}</th>${withVolunteers ? '<th>Active volunteers</th>' : ''}
    <th>Sites</th><th>Chemistry visits</th><th>Biological visits</th><th>Habitat visits</th><th>Volunteer hours</th><th>Miles driven</th>
    </tr></thead><tbody>${body}</tbody></table>`;
}

function gradeSummaryTable(title: string, rows: any[], nameKey: string, nameHead: string) {
  const body = rows.map(r => `<tr><td>${esc(r[nameKey])}</td><td class="r">${n0(r.sites)}</td><td class="r">${n0(r.events)}</td>
    ${['ph', 'do', 'cond', 'ecoli', 'wqi'].map(p => `<td class="r">${n0(r[`${p}_qi`] ?? r[p])}</td><td>${badge(r[`${p}_grade`])}</td>`).join('')}</tr>`).join('');
  return `<h3>${esc(title)}</h3><table class="small"><thead><tr><th>${nameHead}</th><th>Sites</th><th>Visits</th>
    <th>pH QI</th><th></th><th>DO QI</th><th></th><th>Cond. QI</th><th></th><th><i>E. coli</i> QI</th><th></th><th>WQI</th><th></th>
    </tr></thead><tbody>${body}</tbody></table>`;
}

function narrative(d: any, periodLabel: string) {
  const o = d.overview; const s = o.statewide || {};
  const p: string[] = [];
  p.push(`In ${esc(periodLabel)}, ${n0(o.sites)} sites were sampled during a total of ${n0(o.visits)} site visits
    (${n1(o.visitsPerSite)} visits per site on average).`);
  if (o.hucs) {
    const most = (o.mostSampledHucs || []).map((h: any) => `${esc(h.name)} (${h.events}, ${esc(h.basin)} Basin)`).join(', ');
    p.push(`Grades were calculated for each watershed (HUC-12) with sampling results. ${n0(o.hucs)} watersheds had results,
      with the number of samples ranging from ${n0(o.hucEventsMin)} to ${n0(o.hucEventsMax)}.
      ${most ? `The watersheds with the most sampling visits include ${most}.` : ''}`);
  }
  for (const k of ['ph', 'do', 'cond', 'ecoli']) {
    const st = s[k]; if (!st?.grade) continue;
    const fs = (st.fGrades || []).map((h: any) => `${esc(h.name)} (${esc(h.basin)})`);
    p.push(`${PARAM_NAMES[k]} watershed grades averaged ${aAn(st.grade)} ${esc(st.grade)} across all watersheds.
      ${fs.length ? `${fs.length} watershed${fs.length === 1 ? '' : 's'} received an “F”: ${fs.join(', ')}.` : 'No watershed received an “F”.'}`);
  }
  const w = s.wqi;
  if (w?.grade) {
    const lo = (w.lowest || []).map((h: any) => `${esc(h.name)} (${esc(h.grade)}, ${esc(h.basin)})`).join(', ');
    const hi = (w.highest || []).map((h: any) => `${esc(h.name)} (${esc(h.grade)}, ${esc(h.basin)})`).join(', ');
    p.push(`The average watershed WQI was ${aAn(w.grade)} “${esc(w.grade)}”. Lowest-scoring watersheds: ${lo}. Highest-scoring: ${hi}.`);
  }
  return p.map(t => `<p>${t.replace(/\s+/g, ' ')}</p>`).join('');
}

function chartPages(c?: ReportCharts) {
  if (!c) return '';
  const curves = c.curves.map(x => `<img src="${x.url}" alt="${esc(x.title)} quality-index curve with visits">`).join('');
  return `<section class="page">
    <h2>Results on the quality-index curves</h2>
    <p class="muted">Each dot is one visit, placed on the curve that converts the measurement to a 0–100 quality index and coloured
      by grade. Dashed lines are regulatory reference levels. Conductivity: circles = Bluegrass sites, triangles = other bioregions.
      <i>E. coli</i> uses a log scale.</p>
    <div class="charts">${curves}</div>
  </section>
  <section class="page">
    <h2>Grades at a glance</h2>
    <div class="charts">
      ${c.distSites ? `<img src="${c.distSites}" alt="Sites by grade">` : ''}
      ${c.distHucs ? `<img src="${c.distHucs}" alt="Watersheds by grade">` : ''}
    </div>
    ${c.basins ? `<div class="chart-wide"><img src="${c.basins}" alt="River basin WQI"></div>` : ''}
  </section>`;
}

export function buildReportHtml(d: any, periodLabel: string, maps: ReportMap[], charts?: ReportCharts) {
  const t = d.participation?.totals || {};
  const nb = d.notable || { thresholds: {} };
  const th = nb.thresholds;
  const mapPages = maps.map(m => `<section class="page map">
      <h2>${esc(m.title)}</h2><img src="${m.dataUrl}" alt="${esc(m.title)}">${legend(m.legendTitle, m.showSize)}
      ${m.caption ? `<p class="muted">${esc(m.caption)}</p>` : ''}</section>`).join('');

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<title>Kentucky Watershed Watch Results — ${esc(periodLabel)}</title>
<style>
  @page { size: letter landscape; margin: 0.4in; }
  body { font: 10.5pt/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #111827; margin: 0; }
  h1 { font-size: 18pt; margin: 0 0 4px; } h2 { font-size: 13pt; margin: 14px 0 6px; } h3 { font-size: 11pt; margin: 12px 0 4px; }
  .muted { color: #6b7280; font-size: 9pt; }
  .page { break-before: page; } .page:first-of-type { break-before: auto; }
  .tiles { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; margin: 10px 0; }
  .tile { border: 1px solid #e5e7eb; border-radius: 6px; padding: 6px 8px; } .tile b { display: block; font-size: 15pt; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0 10px; font-size: 9pt; }
  table.small { font-size: 8pt; } th, td { border-bottom: 1px solid #e5e7eb; padding: 2px 4px; text-align: left; vertical-align: top; }
  th { background: #f3f4f6; } td.r { text-align: right; } tr { break-inside: avoid; } thead { display: table-header-group; }
  .badge { display: inline-block; min-width: 22px; text-align: center; border-radius: 3px; padding: 0 3px; font-weight: 600;
           -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .map img { display: block; margin: 0 auto; max-width: 100%; max-height: 6.35in; width: auto; height: auto; border: 1px solid #d1d5db; }
  .map h2 { margin-top: 0; }
  .charts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; }
  .charts img, .chart-wide img { width: 100%; height: auto; break-inside: avoid; }
  .chart-wide { margin-top: 8px; }
  .legend { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; font-size: 9pt; margin-top: 4px; }
  .legend .lg i { display: inline-block; width: 12px; height: 12px; border: 1px solid #6b7280; margin-right: 4px; vertical-align: -2px;
                  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  h2, h3 { break-after: avoid-page; } .blk { break-inside: avoid-page; }
  .formula { background: #f9fafb; border-left: 3px solid #2c7bb6; padding: 4px 8px; font-weight: 600; }
</style></head><body>
<section class="page">
  <h1>Kentucky Watershed Watch — Water Quality Results</h1>
  <div class="muted">${esc(periodLabel)} · generated ${esc(new Date().toLocaleDateString())} from kyww.uky.edu</div>
  <div class="tiles">
    <div class="tile"><b>${n0(d.overview.sites)}</b>sites sampled</div>
    <div class="tile"><b>${n0(d.overview.visits)}</b>chemistry visits</div>
    <div class="tile"><b>${n0(d.overview.hucs)}</b>watersheds (HUC-12) graded</div>
    <div class="tile"><b>${n0(t.volunteers)}</b>active volunteers</div>
    <div class="tile"><b>${n0(t.hours)}</b>volunteer hours</div>
    <div class="tile"><b>${n0(t.miles)}</b>miles driven</div>
  </div>
  ${narrative(d, periodLabel)}
  <p class="formula">WQI = 0.08 (pH QI) + 0.22 (Dissolved Oxygen QI) + 0.34 (<i>E. coli</i> QI) + 0.36 (Conductivity QI)</p>
  <p class="muted">Each measurement is converted to a 0–100 quality index (QI); site, watershed, basin and county values are means of
    per-visit QIs. A visit receives a WQI when at least three of the four parameters were measured (weights re-normalised).
    Grades: A ≥ 80, B ≥ 60, C ≥ 40, D ≥ 20, F &lt; 20 (with +/− bands). Conductivity uses Bluegrass-specific breakpoints.
    Volunteer identities are not published.</p>
</section>
${mapPages}
${chartPages(charts)}
<section class="page">
  ${siteTable('Top Ten Best Sites', d.best10 || [])}
  ${d.tiesAtCutoff?.best ? '<p class="muted">Other sites tie with the 10th-place score.</p>' : ''}
  ${siteTable('Top Ten Worst Sites', d.worst10 || [])}
  ${d.tiesAtCutoff?.worst ? '<p class="muted">Other sites tie with the 10th-place score.</p>' : ''}
</section>
<section class="page">
  <h2>Notable Results</h2>
  <p>The following results represent significant impacts to water quality that merit follow-up analysis into causes and sources.</p>
  ${notableTable(`pH ≤ ${th.phLow} SU or ≥ ${th.phHigh} SU`, nb.ph || [], 'pH (SU)', r => n2(r.value))}
  ${notableTable(`Dissolved Oxygen ≤ ${th.doLow} mg/L`, nb.do || [], 'Frequency (min mg/L)', r => `${r.frequency > 1 ? `${r.frequency}×` : '1'} (${n1(r.min)})`, false)}
  ${notableTable(`Conductivity ≥ ${n0(th.condHigh)} µS/cm`, nb.cond || [], 'Conductivity (µS/cm)', r => n0(r.value))}
  ${notableTable(`<i>E. coli</i> ≥ ${n0(th.ecoliHigh)} MPN`, nb.ecoli || [], '<i>E. coli</i> (MPN)', r => n0(r.value))}
</section>
<section class="page">
  <h2>Participation Summary</h2>
  <div class="tiles">
    <div class="tile"><b>${n0(t.volunteers)}</b>active volunteers</div>
    <div class="tile"><b>${n0(t.hours)}</b>volunteer hours (chem ${n0(t.hours_by_type?.stream)} · bio ${n0(t.hours_by_type?.biological)} · habitat ${n0(t.hours_by_type?.habitat)})</div>
    <div class="tile"><b>${n0(t.miles)}</b>miles driven</div>
  </div>
  ${participationTable('Volunteers, sites and visits by river basin', d.participation?.byBasin || [], 'Basin', true)}
  ${participationTable('Sites and visits by county', d.participation?.byCounty || [], 'County', false)}
</section>
<section class="page">
  <h2>Grades by Area</h2>
  ${gradeSummaryTable('River basins', d.basins || [], 'basin', 'Basin')}
  ${gradeSummaryTable('Watersheds (HUC-12)', [...(d.huc12 || [])].sort((a: any, b: any) => (a.basin || '').localeCompare(b.basin || '') || (a.huc12_name || '').localeCompare(b.huc12_name || '')), 'huc12_name', 'Watershed')}
</section>
</body></html>`;
}

/** Print HTML via a hidden iframe (no popup blocker issues). Resolves after the dialog opens. */
export function printHtml(html: string) {
  return new Promise<void>((resolve) => {
    const iframe = document.createElement('iframe');
    Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument!;
    doc.open(); doc.write(html); doc.close();
    const imgs = Array.from(doc.images);
    Promise.all(imgs.map(i => (i.complete ? Promise.resolve() : new Promise(r => { i.onload = i.onerror = r; }))))
      .then(() => {
        iframe.contentWindow!.focus();
        iframe.contentWindow!.print();
        setTimeout(() => { iframe.remove(); resolve(); }, 1000);
      });
  });
}
