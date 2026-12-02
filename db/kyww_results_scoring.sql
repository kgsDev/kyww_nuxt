-- db/kyww_results_scoring.sql
-- Public results mapping: WQI scoring, grades, and site -> HUC-12 / ecoregion / bioregion lookup.
--
-- Single source of truth for the formulas in "2024-25 Data Analysis.xlsx" (WQI sheet +
-- view_sites_samples_county_eco columns AK..AT). Verified against all 402 rows of that sheet:
-- every per-sample QI matches exactly with p_legacy = true.
--
-- Two spreadsheet typos are corrected when p_legacy = false (the default):
--   * pH 6.00-6.25:  sheet divides by (6-5) instead of (6.25-6), so pH 6.1 scores 42 instead of 48
--                    and the curve jumps from ~45 to 60 at pH 6.25.
--   * E. coli 130-240: sheet tests ">1300" instead of ">130", so that band uses the 0-130 slope
--                    (e.g. 233 MPN scores 64 instead of 61).
-- Pass p_legacy => true to reproduce the published 2025 report numbers.
--
-- Run order (once, as the DB owner):
--   1. Load the two reference polygon layers (EPSG:4326) with ogr2ogr, e.g.
--        ogr2ogr -f PostgreSQL PG:"host=localhost port=5434 dbname=... user=..." huc12.shp \
--          -nln public.ref_huc12 -nlt PROMOTE_TO_MULTI -t_srs EPSG:4326 -lco GEOMETRY_NAME=geom \
--          -select HUC_12,HU_12_NAME -overwrite
--        ogr2ogr -f PostgreSQL PG:"..." "https://services3.arcgis.com/ghsX9CKghMvyYjBU/arcgis/rest/services/Ky_Level_III_IV_Ecoregions_WM_gdb/FeatureServer/<L4 layer id>/query?where=1=1&outFields=US_L4CODE&f=geojson" \
--          -nln public.ref_eco_l4 -nlt PROMOTE_TO_MULTI -t_srs EPSG:4326 -lco GEOMETRY_NAME=geom -overwrite
--      (column names below assume huc_12 / hu_12_name / us_l4code after ogr2ogr lower-casing)
--   2. psql -f db/kyww_results_scoring.sql   (dev first: port 5434; it is idempotent)

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Bioregion lookup (Bioregions sheet). BG = Bluegrass, used by conductivity QI.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ref_bioregion (
  us_l4code  text PRIMARY KEY,
  us_l4name  text,
  us_l3code  int,
  us_l3name  text,
  bioregion  text NOT NULL
);

INSERT INTO public.ref_bioregion (us_l4code, us_l4name, us_l3code, us_l3name, bioregion) VALUES
  ('68a','Cumberland Plateau',68,'Southwestern Appalachians','MT'),
  ('68c','Plateau Escarpment',68,'Southwestern Appalachians','MT'),
  ('69d','Dissected Appalachian Plateau',69,'Central Appalachians','MT'),
  ('69e','Cumberland Mountain Thrust Block',69,'Central Appalachians','MT'),
  ('70b','Monongahela Transition Zone',70,'Western Allegheny Plateau','MT'),
  ('70d','Knobs-Lower Scioto Dissected Plateau',70,'Western Allegheny Plateau','MT'),
  ('70f','Ohio/Kentucky Carboniferous Plateau',70,'Western Allegheny Plateau','MT'),
  ('70g','Northern Forested Plateau Escarpment',70,'Western Allegheny Plateau','MT'),
  ('70h','Carter Hills',70,'Western Allegheny Plateau','MT'),
  ('71a','Crawford-Mammoth Cave Uplands',71,'Interior Plateau','PR'),
  ('71b','Mitchell Plain',71,'Interior Plateau','BG'),
  ('71c','Knobs-Norman Upland',71,'Interior Plateau','PR'),
  ('71d','Outer Bluegrass',71,'Interior Plateau','BG'),
  ('71e','Western Pennyroyal Karst Plain',71,'Interior Plateau','PR'),
  ('71f','Western Highland Rim',71,'Interior Plateau','PR'),
  ('71g','Eastern Highland Rim',71,'Interior Plateau','PR'),
  ('71h','Outer Nashville Basin',71,'Interior Plateau','PR'),
  ('71k','Hills of the Bluegrass',71,'Interior Plateau','BG'),
  ('71l','Inner Bluegrass',71,'Interior Plateau','BG'),
  ('72a','Wabash-Ohio Bottomlands',72,'Interior River Valleys and Hills','MVIR'),
  ('72c','Green River-Southern Wabash Lowlands',72,'Interior River Valleys and Hills','MVIR'),
  ('72h','Caseyville Hills',72,'Interior River Valleys and Hills','MVIR'),
  ('73a','Northern Holocene Meander Belts',73,'Mississippi Alluvial Plain','MVIR'),
  ('74a','Bluff Hills',74,'Mississippi Valley Loess Plains','MVIR'),
  ('74b','Loess Plains',74,'Mississippi Valley Loess Plains','MVIR')
ON CONFLICT (us_l4code) DO UPDATE SET bioregion = EXCLUDED.bioregion;

CREATE INDEX IF NOT EXISTS ref_huc12_geom_gix  ON public.ref_huc12  USING gist (geom);
CREATE INDEX IF NOT EXISTS ref_eco_l4_geom_gix ON public.ref_eco_l4 USING gist (geom);

-- ---------------------------------------------------------------------------
-- 2. Site attributes, maintained by trigger (same pattern as set_wwky_site_county).
-- ---------------------------------------------------------------------------
ALTER TABLE public.wwky_sites
  ADD COLUMN IF NOT EXISTS huc12      text,
  ADD COLUMN IF NOT EXISTS huc12_name text,
  ADD COLUMN IF NOT EXISTS eco_l4     text,
  ADD COLUMN IF NOT EXISTS bioregion  text;

CREATE OR REPLACE FUNCTION public.set_wwky_site_hydro_eco() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  pt geometry := COALESCE(
    NEW.wkb_geometry,
    CASE WHEN NEW.longitude IS NOT NULL AND NEW.latitude IS NOT NULL
         THEN ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326) END);
BEGIN
  IF pt IS NULL THEN
    NEW.huc12 := NULL; NEW.huc12_name := NULL; NEW.eco_l4 := NULL; NEW.bioregion := NULL;
    RETURN NEW;
  END IF;

  -- Contains first; nearest-within-~500 m fallback for points on a boundary or outside the state line.
  SELECT h.huc_12, h.hu_12_name INTO NEW.huc12, NEW.huc12_name
  FROM public.ref_huc12 h
  WHERE ST_DWithin(h.geom, pt, 0.005)
  ORDER BY ST_Contains(h.geom, pt) DESC, ST_Distance(h.geom, pt)
  LIMIT 1;

  SELECT e.us_l4code INTO NEW.eco_l4
  FROM public.ref_eco_l4 e
  WHERE ST_DWithin(e.geom, pt, 0.005)
  ORDER BY ST_Contains(e.geom, pt) DESC, ST_Distance(e.geom, pt)
  LIMIT 1;

  SELECT b.bioregion INTO NEW.bioregion FROM public.ref_bioregion b WHERE b.us_l4code = NEW.eco_l4;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_wwky_site_hydro_eco ON public.wwky_sites;
CREATE TRIGGER trg_wwky_site_hydro_eco
  BEFORE INSERT OR UPDATE OF wkb_geometry, latitude, longitude ON public.wwky_sites
  FOR EACH ROW EXECUTE FUNCTION public.set_wwky_site_hydro_eco();

-- Backfill existing sites (fires the trigger).
UPDATE public.wwky_sites SET wkb_geometry = wkb_geometry;

-- ---------------------------------------------------------------------------
-- 3. Quality-index curves (0-100), rounded half away from zero like Excel ROUND().
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.kyww_lerp(x numeric, x0 numeric, x1 numeric, q0 numeric, q1 numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT q0 + (q1 - q0) * (x - x0) / (x1 - x0) $$;

CREATE OR REPLACE FUNCTION public.kyww_ph_qi(v numeric, p_legacy boolean DEFAULT false)
RETURNS int LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN v IS NULL THEN NULL ELSE round(
    CASE WHEN v < 7.5 THEN
      CASE WHEN v < 4    THEN 0
           WHEN v < 5    THEN public.kyww_lerp(v, 4, 5, 0, 20)
           WHEN v < 6    THEN public.kyww_lerp(v, 5, 6, 20, 40)
           WHEN v < 6.25 THEN CASE WHEN p_legacy THEN 40 + 20 * (v - 6)
                                   ELSE public.kyww_lerp(v, 6, 6.25, 40, 60) END
           WHEN v < 6.5  THEN public.kyww_lerp(v, 6.25, 6.5, 60, 80)
           WHEN v < 7    THEN public.kyww_lerp(v, 6.5, 7, 80, 100)
           ELSE 100 END
    ELSE
      CASE WHEN v > 11   THEN 0
           WHEN v > 10   THEN public.kyww_lerp(v, 11, 10, 0, 20)
           WHEN v > 9    THEN public.kyww_lerp(v, 10, 9, 20, 40)
           WHEN v > 8.75 THEN public.kyww_lerp(v, 9, 8.75, 40, 60)
           WHEN v > 8.5  THEN public.kyww_lerp(v, 8.75, 8.5, 60, 80)
           WHEN v > 8    THEN public.kyww_lerp(v, 8.5, 8, 80, 100)
           ELSE 100 END
    END)::int END
$$;

CREATE OR REPLACE FUNCTION public.kyww_do_qi(v numeric)
RETURNS int LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN v IS NULL THEN NULL ELSE round(
    CASE WHEN v < 3  THEN 20 * v / 3
         WHEN v < 4  THEN public.kyww_lerp(v, 3, 4, 20, 40)
         WHEN v < 5  THEN public.kyww_lerp(v, 4, 5, 40, 60)
         WHEN v < 6  THEN public.kyww_lerp(v, 5, 6, 60, 80)
         WHEN v < 15 THEN public.kyww_lerp(v, 6, 15, 80, 100)
         ELSE 100 END)::int END
$$;

-- Bluegrass (BG) and other bioregions use different breakpoints. NULL bioregion = "other",
-- matching the sheet's IF(Bioregion="BG", ..., ...).
CREATE OR REPLACE FUNCTION public.kyww_cond_qi(v numeric, p_bioregion text)
RETURNS int LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN v IS NULL THEN NULL ELSE round(
    CASE WHEN v > 1500 THEN 0
         WHEN v > 800  THEN public.kyww_lerp(v, 1500, 800, 0, 20)
         WHEN p_bioregion = 'BG' THEN
           CASE WHEN v > 650 THEN public.kyww_lerp(v, 800, 650, 20, 40)
                WHEN v > 500 THEN public.kyww_lerp(v, 650, 500, 40, 60)
                WHEN v > 300 THEN public.kyww_lerp(v, 500, 300, 60, 80)
                ELSE 80 + 20 * (300 - v) / 300 END
         ELSE
           CASE WHEN v > 500 THEN public.kyww_lerp(v, 800, 500, 20, 40)
                WHEN v > 300 THEN public.kyww_lerp(v, 500, 300, 40, 60)
                WHEN v > 100 THEN public.kyww_lerp(v, 300, 100, 60, 80)
                ELSE 80 + 20 * (100 - v) / 100 END
    END)::int END
$$;

CREATE OR REPLACE FUNCTION public.kyww_ecoli_qi(v numeric, p_legacy boolean DEFAULT false)
RETURNS int LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN v IS NULL THEN NULL ELSE round(
    CASE WHEN v > 24000 THEN 0
         WHEN v > 2400  THEN public.kyww_lerp(v, 24000, 2400, 0, 20)
         WHEN v > 700   THEN public.kyww_lerp(v, 2400, 700, 20, 40)
         WHEN v > 240   THEN public.kyww_lerp(v, 700, 240, 40, 60)
         WHEN v > 130 AND NOT p_legacy THEN public.kyww_lerp(v, 240, 130, 60, 80)
         ELSE 80 + 20 * (130 - v) / 130 END)::int END
$$;

-- WQI = weighted mean of available QIs (weights re-normalised for missing ones); needs >= 3 of 4.
CREATE OR REPLACE FUNCTION public.kyww_wqi(ph_qi int, do_qi int, cond_qi int, ecoli_qi int)
RETURNS int LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN (ph_qi IS NOT NULL)::int + (do_qi IS NOT NULL)::int
       + (cond_qi IS NOT NULL)::int + (ecoli_qi IS NOT NULL)::int < 3 THEN NULL
    ELSE round(
      ( COALESCE(0.08 * ph_qi, 0) + COALESCE(0.22 * do_qi, 0)
      + COALESCE(0.36 * cond_qi, 0) + COALESCE(0.34 * ecoli_qi, 0) )
      / ( CASE WHEN ph_qi    IS NULL THEN 0 ELSE 0.08 END
        + CASE WHEN do_qi    IS NULL THEN 0 ELSE 0.22 END
        + CASE WHEN cond_qi  IS NULL THEN 0 ELSE 0.36 END
        + CASE WHEN ecoli_qi IS NULL THEN 0 ELSE 0.34 END ))::int
  END
$$;

CREATE OR REPLACE FUNCTION public.kyww_grade(score numeric)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN score IS NULL THEN NULL
    WHEN score >= 95 THEN 'A+' WHEN score >= 85 THEN 'A'  WHEN score >= 80 THEN 'A-'
    WHEN score >= 75 THEN 'B+' WHEN score >= 65 THEN 'B'  WHEN score >= 60 THEN 'B-'
    WHEN score >= 55 THEN 'C+' WHEN score >= 45 THEN 'C'  WHEN score >= 40 THEN 'C-'
    WHEN score >= 35 THEN 'D+' WHEN score >= 25 THEN 'D'  WHEN score >= 20 THEN 'D-'
    ELSE 'F' END
$$;

-- ---------------------------------------------------------------------------
-- 4. Scored chemistry samples for a period. No volunteer or free-text columns, so it is
--    safe to expose (e.g. as an ArcGIS Server query layer) as well as to the Nuxt API.
--    p_to is inclusive. p_months filters calendar months across all years (e.g. '{5,6,7,8}').
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.kyww_sample_scores(
  p_from date DEFAULT NULL, p_to date DEFAULT NULL,
  p_months int[] DEFAULT NULL, p_legacy boolean DEFAULT false)
RETURNS TABLE (
  sample_id int, site_id int, sample_date date,
  stream_name text, basin text, county text, huc12 text, huc12_name text, bioregion text,
  lon double precision, lat double precision,
  ph numeric, do_mgl numeric, cond numeric, ecoli numeric,
  ph_qi int, do_qi int, cond_qi int, ecoli_qi int, wqi int
) LANGUAGE sql STABLE AS $$
  SELECT b.id::int, b.wwky_id::int, b."date"::date,
         s.stream_name::text, s.wwkybasin::text, s.county::text, s.huc12, s.huc12_name, s.bioregion,
         COALESCE(ST_X(s.wkb_geometry), s.longitude::double precision),
         COALESCE(ST_Y(s.wkb_geometry), s.latitude::double precision),
         b."pH"::numeric, b.dissolved_oxygen::numeric, b.conductivity::numeric, b.bacteria_avg_ecoli_cfu::numeric,
         q.ph_qi, q.do_qi, q.cond_qi, q.ecoli_qi,
         public.kyww_wqi(q.ph_qi, q.do_qi, q.cond_qi, q.ecoli_qi)
  FROM public.base_samples b
  JOIN public.wwky_sites s ON s.wwkyid_pk = b.wwky_id
  CROSS JOIN LATERAL (SELECT
      public.kyww_ph_qi(b."pH"::numeric, p_legacy)                      AS ph_qi,
      public.kyww_do_qi(b.dissolved_oxygen::numeric)                    AS do_qi,
      public.kyww_cond_qi(b.conductivity::numeric, s.bioregion)         AS cond_qi,
      public.kyww_ecoli_qi(b.bacteria_avg_ecoli_cfu::numeric, p_legacy) AS ecoli_qi) q
  WHERE (p_from   IS NULL OR b."date"::date >= p_from)
    AND (p_to     IS NULL OR b."date"::date <= p_to)
    AND (p_months IS NULL OR EXTRACT(MONTH FROM b."date")::int = ANY (p_months))
$$;

COMMIT;

-- Sanity checks against the 2025 report (Top-10 best should start 3688 = 96, 3712 = 93, 4033 = 92):
--   SELECT site_id, round(avg(wqi)) FROM kyww_sample_scores('2025-01-01','2025-12-31',NULL,true)
--   GROUP BY site_id HAVING count(wqi) > 0 ORDER BY avg(wqi) DESC LIMIT 10;
--   SELECT kyww_ph_qi(6.1, true), kyww_ph_qi(6.1);      -- 42, 48
--   SELECT kyww_ecoli_qi(233, true), kyww_ecoli_qi(233); -- 64, 61
