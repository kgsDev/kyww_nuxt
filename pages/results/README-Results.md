# Public Results Map (`/results`)

Public, anonymized maps and tables of Kentucky Watershed Watch water-quality results for any
year, range of years, or date range, optionally limited to certain months, with a printable
PDF report modelled on the annual report.

**What it shows**

- **Site grades** – a bubble per monitoring site, coloured by grade for the selected parameter
  (pH, dissolved oxygen, conductivity, *E. coli*, or the overall WQI) and sized by number of visits.
- **Watershed (HUC-12) grades** – each sampled HUC-12 coloured by its grade.
- **Site summaries** – every site's averages and grades for the period (sort by WQI for best/worst).
- **Site event results** – every visit, with notable values highlighted (pH ≤ 6 or ≥ 9, DO ≤ 4 mg/L,
  conductivity ≥ 1,000 µS/cm, *E. coli* ≥ 5,000 MPN) and a *Notable results only* switch.
- The PDF report keeps the annual-report layout: Top 10 best and worst sites and the four notable-result lists.
- **Participation** – active volunteers, sites and visits by river basin and by county, total
  volunteer hours and miles driven.
- **Grades by area** – HUC-12s, river basins and counties.
- **Charts** – the four quality-index curves (as in the annual report) with every visit in the
  period plotted on them and coloured by grade; how many sites and watersheds got each grade;
  and scores by basin, county or watershed.
- All tables sort by clicking a column header, filter Excel-style (text boxes for site/stream, drop-downs for
  basin, county and grade), show units under the headers, and download as CSV (the filtered, sorted rows). Clicking a site number (or a watershed name)
  zooms the map to it and opens its popup; the popup's *Full site report* link opens the site page in a new tab.
- **Create PDF report** – picks the maps to include (and, optionally, the charts), renders them,
  and opens the browser's print dialog (choose *Save as PDF*). Pages are letter landscape.

Scoring follows the formulas in *2024-25 Data Analysis.xlsx*, with two formula typos corrected (§3).
Before those corrections, every per-visit score was checked against all 402 rows of that sheet and matched.

---

## Contents

1. [How it fits together](#1-how-it-fits-together)
2. [The formulas](#2-the-formulas)
3. [Corrections to the 2025 spreadsheet](#3-corrections-to-the-2025-spreadsheet)
4. [How new data and new sites are picked up](#4-how-new-data-and-new-sites-are-picked-up)
5. [Files](#5-files)
6. [Setup on a new database](#6-setup-on-a-new-database)
7. [Map configuration](#7-map-configuration)
8. [API reference](#8-api-reference)
9. [Changing the rules](#9-changing-the-rules)
10. [Privacy / anonymization](#10-privacy--anonymization)
11. [Troubleshooting](#11-troubleshooting)
12. [Annual data-quality checks](#12-annual-data-quality-checks)

---

## 1. How it fits together

```
 Portal data entry (Directus)            Reference polygons (loaded once with ogr2ogr)
   base_samples, biological_samples,       ref_huc12   (HUC-12 code + name)
   habitat_samples, wwky_sites             ref_eco_l4  (Level IV ecoregion code)
          │                                ref_bioregion (L4 code → BG / PR / MT / MVIR)
          │                                       │
          │   trigger trg_wwky_site_hydro_eco ◄────┘
          │   fills wwky_sites.huc12, huc12_name, eco_l4, bioregion
          ▼
 Postgres function kyww_sample_scores(from, to, months)
   → one row per chemistry visit with pH/DO/Cond/E. coli QIs and WQI
          │
          ▼
 Nuxt API  GET /api/results          (averages, ranks, notables, participation; 15-min cache)
 Nuxt API  GET /api/results-years    (years with data; 1-hour cache)
          │
          ▼
 pages/results/index.vue  +  composables/useResultsMap.ts (ArcGIS map)
          │                          + components/results/Charts.vue (Chart.js)
          │
          └── utils/resultsReport.ts (+ utils/resultsCharts.ts) → printable HTML → "Save as PDF"
```

Design choices:

- **Scoring lives in Postgres only.** The QI curves, WQI and grade cutoffs are SQL functions, so the
  website, any ArcGIS Server query layer and ad-hoc SQL all give the same numbers.
- **Nothing is precomputed.** Scores are calculated when the page asks for them, so new or
  corrected samples show up without a rebuild step (see §4).
- **The API only averages and ranks.** It never sends volunteer identities to the browser.
- **The HUC-12 map is joined in the browser.** The polygons come from ArcGIS Server; the page colours
  each one by looking its code up in the API's grades. Nothing has to be republished when the data changes.
- **The PDF is generated in the browser.** The page takes screenshots of the map (with zoom-level
  snapping off so the whole state fits), draws the charts on hidden canvases, builds the report as
  HTML (letter landscape), and prints it from a hidden frame. No server-side PDF software is needed.

> **Which database?** The raw-Postgres API routes, these included, always read **production
> (port 5433)**, even from the dev server. Schema changes need to be on 5433 for the page to work.
> Test them on dev (5434) first.

---

## 2. The formulas

### 2.1 Quality index (QI) per parameter, per visit

Each measurement becomes a 0–100 **quality index** by straight-line interpolation between
breakpoints, then rounded to a whole number (half away from zero, like Excel `ROUND`).

**pH (SU)** – best between 7 and 8, falling off on both sides

| pH | QI |
|---|---|
| < 4 | 0 |
| 4 → 5 | 0 → 20 |
| 5 → 6 | 20 → 40 |
| 6 → 6.25 | 40 → 60 |
| 6.25 → 6.5 | 60 → 80 |
| 6.5 → 7 | 80 → 100 |
| 7 – 8 | 100 |
| 8 → 8.5 | 100 → 80 |
| 8.5 → 8.75 | 80 → 60 |
| 8.75 → 9 | 60 → 40 |
| 9 → 10 | 40 → 20 |
| 10 → 11 | 20 → 0 |
| > 11 | 0 |

**Dissolved oxygen (mg/L)** – higher is better

| DO | QI |
|---|---|
| 0 → 3 | 0 → 20 |
| 3 → 4 | 20 → 40 |
| 4 → 5 | 40 → 60 |
| 5 → 6 | 60 → 80 |
| 6 → 15 | 80 → 100 |
| ≥ 15 | 100 |

**Conductivity (µS/cm)** – lower is better. The breakpoints depend on the site's **bioregion**: the
Bluegrass (BG) has naturally higher conductivity.

| Bluegrass (BG) | QI | | All other bioregions | QI |
|---|---|---|---|---|
| > 1500 | 0 | | > 1500 | 0 |
| 1500 → 800 | 0 → 20 | | 1500 → 800 | 0 → 20 |
| 800 → 650 | 20 → 40 | | 800 → 500 | 20 → 40 |
| 650 → 500 | 40 → 60 | | 500 → 300 | 40 → 60 |
| 500 → 300 | 60 → 80 | | 300 → 100 | 60 → 80 |
| 300 → 0 | 80 → 100 | | 100 → 0 | 80 → 100 |

**E. coli (MPN/100 mL)** – lower is better

| *E. coli* | QI |
|---|---|
| > 24,000 | 0 |
| 24,000 → 2,400 | 0 → 20 |
| 2,400 → 700 | 20 → 40 |
| 700 → 240 | 40 → 60 |
| 240 → 130 | 60 → 80 |
| 130 → 0 | 80 → 100 |

SQL: `kyww_ph_qi(v)`, `kyww_do_qi(v)`, `kyww_cond_qi(v, bioregion)`, `kyww_ecoli_qi(v)`.
The same breakpoints are copied into `QI_CURVES` in `utils/resultsGrades.ts` to **draw** the curves
(scoring is only ever done in SQL). The grade shading on the site-page chart
(`components/SiteParameterChart.vue`) is the measurement range of each grade on these curves.

### 2.2 Bioregion

Each site's bioregion comes from the **Level IV ecoregion** it falls in (`ref_bioregion` table,
from the *Bioregions* sheet):

| Bioregion | Level IV codes |
|---|---|
| **BG** – Bluegrass | 71b, 71d, 71k, 71l |
| **PR** – Pennyroyal | 71a, 71c, 71e, 71f, 71g, 71h |
| **MT** – Mountains | 68a, 68c, 69d, 69e, 70b, 70d, 70f, 70g, 70h |
| **MVIR** – Mississippi Valley–Interior River | 72a, 72c, 72h, 73a, 74a, 74b |

Only BG vs. "everything else" changes a score (conductivity). A site with no bioregion is scored as
"everything else", the same as the spreadsheet's `IF(Bioregion="BG", …, …)`.

### 2.3 Water Quality Index (WQI) per visit

```
WQI = 0.08 × pH QI + 0.22 × DO QI + 0.36 × Conductivity QI + 0.34 × E. coli QI
```

- A visit gets a WQI only if **at least 3 of the 4** parameters were measured.
- If one is missing, the remaining weights are scaled up to sum to 1 (the weighted sum is divided
  by the sum of the weights present). Example: no pH →
  `(0.22·DO + 0.36·Cond + 0.34·Ec) / 0.92`.
- Rounded to a whole number.

SQL: `kyww_wqi(ph_qi, do_qi, cond_qi, ecoli_qi)`.

### 2.4 Grades

| Score | Grade | | Score | Grade |
|---|---|---|---|---|
| ≥ 95 | A+ | | ≥ 45 | C |
| ≥ 85 | A | | ≥ 40 | C− |
| ≥ 80 | A− | | ≥ 35 | D+ |
| ≥ 75 | B+ | | ≥ 25 | D |
| ≥ 65 | B | | ≥ 20 | D− |
| ≥ 60 | B− | | < 20 | F |
| ≥ 55 | C+ | | | |

Map colours use the letter only (A, B, C, D, F); tables show the full grade with + or −.

SQL: `kyww_grade(score)`. The same cutoffs are in `gradeOf()` in `utils/resultsGrades.ts`, which the
API, the page, the charts and the PDF all use. **Keep the SQL and that file in sync** if they ever change.

### 2.5 Site, watershed, basin and county scores

For any group of visits in the selected period (one site, one HUC-12, one basin, one county):

- **Parameter score** = mean of the per-visit QIs that exist (not the QI of the mean measurement).
- **WQI** = mean of the per-visit WQIs that exist.
- **Measurement shown** (e.g. "pH 7.5") = plain mean of the raw values, for context only.
- **Grade** = grade of the **rounded** score, so a table never shows "55 C".
  The spreadsheet grades the unrounded mean; this changes 4 of 209 site grades in 2025, all at .5 boundaries.

Sites are assigned to a HUC-12, basin and county by their location; a group's visits are all
visits at the sites inside it.

### 2.6 Statewide watershed grades (report narrative)

"DO watershed grades averaged a B+" = grade of the rounded mean of all HUC-12 DO scores.
The PDF also lists HUC-12s graded F, and the three lowest and three highest HUC-12s by WQI.

### 2.7 Best / worst 10 sites

- Ranked by the site's **unrounded** mean WQI.
- Only sites with at least *N* WQI-scored visits (default 1; *Advanced → Minimum scored visits*).
- Ties go to the site with more scored visits. If other sites tie the 10th-place score, the page
  and PDF say so. In 2025, four sites tie at 45 for 10th-worst.

### 2.8 Notable results (inclusive thresholds)

| Table | Rule | One row per |
|---|---|---|
| pH | ≤ 6.0 or ≥ 9.0 | visit |
| Dissolved oxygen | ≤ 4.0 mg/L | site (shows how many visits, and the lowest value) |
| Conductivity | ≥ 1,000 µS/cm | visit |
| *E. coli* | ≥ 5,000 MPN | visit |

The 2025 report listed only the 5.75 pH reading, which suggests it used **< 6 / > 9** in practice;
with ≤ 6 / ≥ 9 there are nine 2025 hits, mostly at exactly 6.0. Change `NOTABLE` in
`results.get.ts` if strict inequalities are wanted (§9).

### 2.9 Participation

Counted across **all three sample types** (chemistry, biological, habitat) in the period:

- **Active volunteers** = distinct people who were the lead sampler (`volunteer_id`) or an
  additional sampler (the `*_directus_users` join tables) on any visit. Counted on the server;
  only totals are returned.
- **Sites / visits** = chemistry (`base_samples`) sites and visits; biological and habitat visits
  are shown in their own columns.
- **Volunteer hours** = sum of `total_volunteer_minutes` ÷ 60.
- **Miles driven** = sum of `miles_driven`.
- By basin and by county use the site's `wwkybasin` and `county`.

If one trip covers chemistry and biological sampling and miles are entered on both forms, they
are counted twice. Hours and miles are also broken down by sample type so this can be checked.

---

## 3. Corrections to the 2025 spreadsheet

The site uses the curves in the *WQI* lookup sheet (§2.1). Two formulas in the 2025
spreadsheet (*view_sites_samples_county_eco*) don't follow that sheet, and the site corrects them:

| Column | Spreadsheet formula | Problem | Site uses |
|---|---|---|---|
| **AK `pH_QI`**, pH 6.00–6.25 | `40+20*(I2-6)/(6-5)` | divides by 1 instead of the band width 0.25; pH 6.1 → 42 instead of 48, and the curve jumps from ~45 to 60 at 6.25 | `40 → 60` across 6.00–6.25 |
| **AQ `Ecoli_QI`**, 130–240 MPN | `IF(L2>1300, …)` | can never be true (values > 240 are caught earlier), so 130–240 uses the 0–130 formula; 200 → 69 instead of 67 | `80 → 60` across 130–240 |

Effect on 2025: no pH visits fall in the band. About 50 *E. coli* visits drop 1–3 points, 26 site
WQIs drop about 1 point, and one site grade changes (631: B → B−). The Best 10, the Worst 10
and the HUC-12 grades are unchanged.

The SQL functions keep an optional `p_legacy` argument (default `false`) so the spreadsheet's
numbers can still be reproduced in SQL for an audit. The website no longer offers that option.

```sql
-- Top 10 for 2025 (corrected curves): 3688 (96), 3712 (93), 4033 (92), 3710 (91), 3975 (90) …
SELECT site_id, round(avg(wqi)) FROM kyww_sample_scores('2025-01-01','2025-12-31')
GROUP BY site_id HAVING count(wqi) > 0 ORDER BY avg(wqi) DESC LIMIT 10;

SELECT kyww_ph_qi(6.1, true), kyww_ph_qi(6.1);       -- spreadsheet 42, corrected 48
SELECT kyww_ecoli_qi(233, true), kyww_ecoli_qi(233);  -- spreadsheet 64, corrected 61
```

Other differences from the 2025 annual report, which have nothing to do with these corrections:

- **Grade rounding** – see §2.5 (4 site grades in 2025).
- **Source data** – the report's figures for site 2132 (DO 2.0, WQI 36) and conductivity at
  3104 / 1943 differ from the visit records in the database. The site always calculates from the database.
- **Notable lists** – the report omitted some results that meet the thresholds (pH = 6.0;
  *E. coli* at sites 3598 and 8057).

---

## 4. How new data and new sites are picked up

### New or edited samples – nothing to do

Samples entered or corrected in the portal (`base_samples`, `biological_samples`,
`habitat_samples`) are scored when `/api/results` runs, so they appear automatically:

| Cache | Lifetime | Effect |
|---|---|---|
| `/api/results` | 15 min per distinct query | a new sample can take up to 15 min to appear for a period someone has already viewed |
| `/api/results-years` | 1 hour | a new year appears in the dropdowns within an hour |

Restarting the Nuxt server clears both caches. Years before 1985 or in the future are ignored
in the dropdowns, so a mistyped date (e.g. year `0008`) won't show up there. It is still worth
finding and fixing:

```sql
SELECT id, wwky_id, "date" FROM public.base_samples
WHERE "date" < DATE '1985-01-01' OR "date" > CURRENT_DATE ORDER BY "date";
```

### New sites or moved sites – automatic, with one caveat

The trigger `trg_wwky_site_hydro_eco` sets `huc12`, `huc12_name`, `eco_l4` and `bioregion` whenever
a site is **inserted** or its `wkb_geometry`, `latitude` or `longitude` is **updated**, the same
way `set_wwky_site_county` sets the county.

- A site within ~500 m outside every polygon (on a state line or boundary) takes the nearest one.
- A site farther away gets `NULL`: it still has a site grade, but no HUC-12 grade, and conductivity uses non-Bluegrass breakpoints.
  The page notes how many sites are missing a HUC-12.
- **Caveat:** the trigger prefers `wkb_geometry`. If a site is moved by editing only `latitude`/`longitude`
  and `wkb_geometry` is not updated as well, the old geometry is used. To re-run one site by hand:

  ```sql
  UPDATE public.wwky_sites SET wkb_geometry = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)
  WHERE wwkyid_pk = 1234;
  ```

Sites with samples but no HUC-12 or bioregion:

```sql
SELECT wwkyid_pk, stream_name, latitude, longitude, huc12, bioregion
FROM public.wwky_sites s
WHERE (huc12 IS NULL OR bioregion IS NULL)
  AND EXISTS (SELECT 1 FROM public.base_samples b WHERE b.wwky_id = s.wwkyid_pk);
```

### Dev ↔ production sync

The new columns, trigger, functions and `ref_*` tables are ordinary database objects, so they go
along with the usual `pg_dump`/`pg_restore` sync between production and dev.

### Updating the reference layers (new WBD or ecoregion release)

1. Reload the table with `ogr2ogr … -overwrite` (§6).
2. Re-run the trigger on every site:
   ```sql
   UPDATE public.wwky_sites SET wkb_geometry = wkb_geometry;
   ```
3. Update the HUC-12 map service in ArcGIS Server to the **same** HUC-12 release; polygons are
   matched to grades by 12-digit code.
4. Restart Nuxt (or wait 15 min) to clear the results cache.

---

## 5. Files

| File | Purpose |
|---|---|
| `db/kyww_results_scoring.sql` | `ref_bioregion`; site columns and trigger; QI, WQI and grade functions; `kyww_sample_scores()`. Safe to re-run. |
| `server/api/results.get.ts` | Public results API: averages, rankings, notable results, participation. |
| `server/api/results-years.get.ts` | Years that have chemistry data. |
| `composables/useResultsMap.ts` | ArcGIS map: site bubbles, HUC-12 choropleth, reference layers, map screenshots for the PDF. |
| `utils/resultsMapConfig.ts` | **Edit this one** – layer web addresses, HUC-12 field names, grade colours, ecoregion symbology. |
| `utils/resultsReport.ts` | Builds the printable report HTML and prints it through a hidden frame. |
| `pages/results/index.vue` | The `/results` page. |
| `pages/results/help.vue` | Public help page (`/results/help`): plain-language version of this README, linked from the results page. |
| `utils/resultsGrades.ts` | Grade cutoffs (`gradeOf`), QI curve breakpoints and reference lines for charts. Shared by server and browser. |
| `utils/resultsCharts.ts` | Chart.js configurations (curves, grade distribution, scores by area) and off-screen rendering for the PDF. |
| `components/results/Charts.vue` | The *Charts* tab (`<ResultsCharts>`). |
| `components/results/SortTh.vue` | Clickable sortable header cell (`<ResultsSortTh>`). |
| `composables/useTableSort.ts` | Sorting for the page's tables (nulls last, natural text order). |
| `composables/useTableFilter.ts` | Excel-style column filters (contains / exact match; grade options in grade order). |
| `components/results/DataTable.vue` | `<ResultsDataTable>`: the table used on every tab – sorting, filters, paging, CSV download, notable highlighting. |
| `utils/resultsColumns.ts` | Column definitions (labels, units, formats, filters, notable flags) for each table. |
| `utils/csv.ts` | Excel-friendly CSV (UTF-8 BOM, quoting). |

---

## 6. Setup on a new database

Run in this order, on dev (5434) and then production (5433). Database: **`kgsdb`**.

```fish
set -x PGPASSWORD 'directus-db-password'      # bash: export PGPASSWORD='…'
```

**1. HUC-12 polygons** – load them with the column names the trigger expects (`huc_12`, `hu_12_name`).
If your shapefile's fields have other names, rename them in `-sql`; the layer name is the file name
without `.shp`.

```bash
ogr2ogr -f PostgreSQL PG:"host=localhost port=5433 dbname=kgsdb user=directus" /path/to/huc12.shp -sql "SELECT HUC12 AS huc_12, Name AS hu_12_name FROM huc12" -nln public.ref_huc12 -nlt PROMOTE_TO_MULTI -t_srs EPSG:4326 -lco GEOMETRY_NAME=geom -overwrite
```

Check that the codes are 12-character text with leading zeros:

```bash
psql -h localhost -p 5433 -U directus -d kgsdb -c "SELECT min(pg_typeof(huc_12)::text), min(huc_12), length(min(huc_12)), count(*) FROM public.ref_huc12;"
```

**2. Level IV ecoregions** (KDOW layer 0, field `US_L4CODE`):

```bash
ogr2ogr -f PostgreSQL PG:"host=localhost port=5433 dbname=kgsdb user=directus" "https://services3.arcgis.com/ghsX9CKghMvyYjBU/arcgis/rest/services/Ky_Level_III_IV_Ecoregions_WM_gdb/FeatureServer/0/query?where=1%3D1&outFields=US_L4CODE&outSR=4326&f=geojson" -nln public.ref_eco_l4 -nlt PROMOTE_TO_MULTI -t_srs EPSG:4326 -lco GEOMETRY_NAME=geom -overwrite
```

**3. Scoring script** (from the repo root):

```bash
psql -h localhost -p 5433 -U directus -d kgsdb -f db/kyww_results_scoring.sql
```

On the first run, a `NOTICE: trigger … does not exist, skipping` message is expected.
`UPDATE <n>` is the backfill of every site.

**4. Check:**

```bash
psql -h localhost -p 5433 -U directus -d kgsdb -c "SELECT count(*) sites, count(huc12) with_huc, count(bioregion) with_bioregion FROM public.wwky_sites;"
```

Then run the Top-10 check in §3.

---

## 7. Map configuration

Everything lives in `utils/resultsMapConfig.ts`.

**HUC-12 layer (`HUC12_LAYER`)**

- `url` must point at a **layer**, not a whole service: `…/MapServer/<id>` or `…/FeatureServer/<id>`.
- `codeField` / `nameField` are a starting point. The map reads the service's fields and accepts
  `HUC_12`, `HUC12`, `huc12`, `Name`, `HU_12_NAME` and the like. The browser console logs the fields it used.
- The code can be text or a number; the map adds back a dropped leading zero.
- Leave the HUC-12 layer drawing at all scales. The PDF captures maps at the statewide view, so a
  scale limit would leave the watershed maps in the PDF blank.

**Other layers (`REFERENCE_LAYERS`)**

- Listed in drawing order (first = bottom). `group: 'reference'` layers start hidden;
  `group: 'base'` layers (basins, counties, streams) start visible.
- Kinds: `feature`, `map-image`, `tile`, `imagery`, `wms`, `portal` (ArcGIS Online item id),
  `geojson`. A layer with a blank `url`/`itemId` is skipped.
- `props` passes ArcGIS layer settings straight through: `renderer`, `labelingInfo`,
  `popupTemplate`, `outFields`, `minScale`/`maxScale`, and so on. The ecoregion layer uses it to
  colour by bioregion and label Level IV codes.

**Popups:** every feature layer (and each sublayer of a map-image layer) gets a popup built from its
own fields: title from the service's display field, then every attribute except system fields
(OBJECTID, Shape…, GlobalID). Per layer, in `REFERENCE_LAYERS`:
`popup: { title: '{NAME} County', fields: [] }` (title only), `popup: { fields: ['GNIS_NAME', 'REACHCODE'] }`
(choose and order fields), `popup: false` (none), or a full `popupTemplate` in `props`. WMS layers
(e.g. NLCD) only show a popup if the server answers GetFeatureInfo.

**Scale ranges:** `minScale` = most zoomed-out scale at which the layer draws, `maxScale` = most
zoomed-in, `0` = no limit. Kentucky fills the screen at about 1:3–4 million.
Example: `props: { minScale: 1500000 }` shows NHD streams only once zoomed in.

**Symbology set in code** (these replace the service's own symbols):

| What | Where |
|---|---|
| Grade colours A–F | `GRADE_CLASSES` in `resultsMapConfig.ts` (also used in tables and the PDF legend) |
| Site bubble sizes | `siteRenderer()` → `visualVariables` in `useResultsMap.ts` |
| HUC-12 fills and outlines; unsampled watersheds | `hucRenderer()` → `uniqueValueInfos` / `defaultSymbol` in `useResultsMap.ts` |
| Basin outline | `makeReferenceLayer()` → `outline('#1f2937', 2)` |
| County outline | `makeReferenceLayer()` → `case 'geojson'` → `outline('#6b7280', 0.6)` |
| Ecoregion colours | `BIOREGIONS` / `ECOREGION_PROPS` in `resultsMapConfig.ts` |

To style basins or counties in ArcGIS Server instead, remove their `renderer:` in `makeReferenceLayer()`.

---

## 8. API reference

### `GET /api/results`

| Param | Example | Notes |
|---|---|---|
| `from`, `to` | `2025-01-01`, `2025-12-31` | inclusive; omit both for all time |
| `months` | `5,6,7,8` | calendar months across every year in the range |
| `minSamples` | `2` | minimum scored visits for best/worst ranking (1–50) |

Response keys: `query`, `overview` (counts, most-sampled HUC-12s, `statewide` grades),
`sites` (GeoJSON points with per-parameter `*_n`, mean, `*_qi`, `*_grade`, `*_cls`),
`huc12`, `basins`, `counties`, `best10`, `worst10`, `tiesAtCutoff`, `notable`
(`thresholds`, `ph`, `do`, `cond`, `ecoli`), `participation` (`totals`, `byBasin`, `byCounty`),
`visits` (compact table `{ fields, rows }` – one row per visit: site, date, the four values and
their QIs, WQI, and `bg` = 1 for Bluegrass; used by the curve charts).

### `GET /api/results-years`

Array of years with chemistry samples, newest first.

### Page URLs

The page keeps its settings in the URL, so any view can be bookmarked or shared, e.g.

```
/results?mode=range&yfrom=2024&yto=2025&months=6,7,8&param=ecoli&view=huc12
```

`mode` = `year` | `range` | `custom`; `year`; `yfrom`/`yto`; `from`/`to` (custom dates);
`months`; `min`; `param` = `wqi` | `ph` | `do` | `cond` | `ecoli`;
`view` = `sites` | `huc12` | `both`.

---

## 9. Changing the rules

| To change | Edit | Then |
|---|---|---|
| QI breakpoints | `kyww_*_qi` functions in `db/kyww_results_scoring.sql`, **and** `QI_CURVES` in `utils/resultsGrades.ts` (charts) and the bands in `SiteParameterChart.vue` | re-run the script on dev, then prod; redeploy |
| WQI weights or the 3-of-4 rule | `kyww_wqi` in the same file | same |
| Grade cutoffs | `kyww_grade` (SQL) **and** `gradeOf` (`utils/resultsGrades.ts`) | same, plus redeploy |
| Anything in the formulas, grades or thresholds | also update the plain-language numbers in `pages/results/help.vue` | redeploy |
| Regulatory reference lines on the charts | `QI_REFERENCE_LINES` in `utils/resultsGrades.ts` | redeploy |
| Bioregion of a Level IV code | `ref_bioregion` (the script's `INSERT … ON CONFLICT` updates it) | `UPDATE wwky_sites SET wkb_geometry = wkb_geometry;` |
| Notable thresholds | `NOTABLE` in `results.get.ts` (inclusive `≤` / `≥`) | redeploy |
| Colours, layers, scales | `utils/resultsMapConfig.ts` | redeploy |

Because nothing is stored, a formula change applies to **every** period, past years included, as
soon as the cache clears. To keep a published year frozen, keep its PDF, or add a version of the
formulas for that year rather than editing the existing curves.

---

## 10. Privacy / anonymization

The public API and the PDF include only:

- site number, stream name, river basin, county, HUC-12, and the site's location as stored;
- sample dates and measured values;
- **counts** of volunteers, visits, hours and miles.

They never include volunteer names, IDs or emails, site descriptions, or free-text observations.
Volunteer IDs are read on the server only to count distinct people; they are not sent to the browser.

Site coordinates are published exactly as stored, the same as the existing public site map.
If some sites are on private property, round or offset the `lon`/`lat` in `results.get.ts` before
the GeoJSON is built.

---

## 11. Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `fe_sendauth: no password supplied` (ogr2ogr/psql) | set `PGPASSWORD` (§6) |
| `PostgreSQL driver doesn't currently support database creation` | follows from the login failure above, or wrong `dbname` (use `kgsdb`) |
| `Unknown option name '--'` | the `--` was copied from a SQL comment; run the command on one line |
| HUC-12 polygons missing or all "not sampled" | `HUC12_LAYER.url` must end in a layer number; check the field names in the console (`[results map] HUC-12 layer …`); make sure "Map shows" is Watersheds or Both; check `/api/results` → `overview.hucs` > 0 |
| `overview.hucs` is 0 / sites have no HUC | production (5433) is missing the HUC setup – run §6 on 5433 |
| `malformed array literal` when choosing months | old `sql.array()` code; months are sent as `'{5,6,7}'` with `::int[]` |
| Odd year (e.g. "8") in the dropdown | mistyped sample date (§4); the years query now ignores < 1985 and future dates |
| New data not showing | 15-minute results cache – wait or restart Nuxt |
| Watershed maps blank in the PDF | a scale limit on the HUC-12 layer; the PDF captures at statewide scale |
| PDF map clips the east/west ends of the state | fixed: the capture turns off zoom-level snapping and pads the state extent 4% |
| Print dialog doesn't open | the browser blocked printing from a frame; try Chrome/Edge, or allow pop-ups for the site |

---

## 12. Annual data-quality checks

The *Site event results* tab (sort each parameter high → low and low → high) is the quickest
visual check. These queries find the usual problems directly (run against production, 5433):

```sql
-- Zeros that should be blank. pH 0 and conductivity 0 are not possible in a stream;
-- E. coli 0 (no colonies) and DO 0 (anoxic) can be real but are worth a look.
SELECT id, wwky_id, "date", "pH", dissolved_oxygen, conductivity, bacteria_avg_ecoli_cfu
FROM public.base_samples
WHERE "pH" = 0 OR conductivity = 0 OR dissolved_oxygen = 0
ORDER BY "date" DESC;

-- Visits that match the data-entry form's built-in test values (Ctrl+Q test fill):
-- pH 7.2, DO 8.5, conductivity 1500, 120 volunteer minutes, 15 miles.
SELECT id, wwky_id, "date", "pH", dissolved_oxygen, conductivity, total_volunteer_minutes, miles_driven
FROM public.base_samples
WHERE "pH" = 7.2 AND dissolved_oxygen = 8.5 AND conductivity = 1500
ORDER BY "date" DESC;

-- Out-of-range values
SELECT id, wwky_id, "date", "pH", dissolved_oxygen, conductivity, bacteria_avg_ecoli_cfu
FROM public.base_samples
WHERE "pH" NOT BETWEEN 3 AND 12 OR dissolved_oxygen > 20 OR conductivity > 5000
ORDER BY "date" DESC;
```

Fix records in Directus (set a wrong 0 to empty, not to another number). Results pick up the
corrections within 15 minutes.