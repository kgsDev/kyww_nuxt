# Water Quality Data — Data Dictionary

This page describes every column in the downloadable CSV files. Three datasets are
available — **Stream Chemistry**, **Biological**, and **Habitat** — each filtered
by the date range you choose. All three share the same site-location columns at the
end of the file (`site_id` through `longitude`), so they can be joined or stacked.

Dates are exported as `YYYY-MM-DD`. Blank cells mean the value was not recorded.
Only sites with a known location are included.

---
 
## Shared site columns (all three files)
 
| Column | Description |
|---|---|
| `site_id` | WWKY site identifier (`wwkyid_pk`). |
| `site_description` | Free-text description of the monitoring location. |
| `stream_name` | Name of the stream or waterbody. |
| `wwkybasin` | River basin name. |
| `wwkybasin_id` | Numeric basin identifier. |
| `county` | Kentucky county the site falls in. |
| `latitude` / `longitude` | Decimal degrees (WGS84). Derived from the site's map point where available, otherwise the recorded lat/long. |
 
Every file also begins with:
 
| Column | Description |
|---|---|
| `sample_id` | Unique identifier for the individual sample/assessment. |
| `sample_date` | Date the sample or assessment was collected. |
 
---
 
## Stream Chemistry (`wwky_stream_*.csv`)
 
Physical and chemical measurements collected during a stream sampling event.
 
| Column | Units / Values | Description |
|---|---|---|
| `water_temperature` | °C | Water temperature. |
| `pH` | standard units | Acidity/alkalinity (0–14). |
| `dissolved_oxygen` | mg/L | Dissolved oxygen concentration. |
| `conductivity` | µS/cm | Specific conductance. |
| `bacteria_avg_ecoli_cfu` | CFU / 100 mL | Average *E. coli* count. |
| `turbidity` | code | Visual turbidity category. |
| `transparency_tube_measure` | cm | Water clarity via transparency tube (higher = clearer). |
| `rainfall_amount` | code | Recent-rainfall category (raw lookup code). |
| `current_weather` | code | Weather-at-sampling category (raw lookup code). |
| `stream_flow_visual` | code | Visual stream-flow category (raw lookup code). |
| `rainfall_lookup_text` | text | Human-readable rainfall category for `rainfall_amount`. |
| `weather_lookup_text` | text | Human-readable weather for `current_weather`. |
| `flow_lookup_text` | text | Human-readable flow for `stream_flow_visual`. |
 
The `*_lookup_text` columns are the decoded labels for the three code columns beside
them — use whichever form suits your analysis.
 
---
 
## Grading benchmarks
 
Stream chemistry results are graded **A (good)** through **F (poor)** in the Kentucky
Watershed Watch Results using the scale below. These grades are a
screening aid to help interpret the numbers — they are not stored in the CSV export.
 
**Temperature** — no grade is calculated.
 
**pH** — graded on two scales depending on whether the reading falls on the acidic or
alkaline side of 8.0:
 
| Grade | pH ≤ 8.0 | pH ≥ 8.0 |
|---|---|---|
| A | 7.0 – 8.0 | 8.1 – 8.5 |
| B | 6.5 – 6.9 | 8.6 – 8.74 |
| C | 6.25 – 6.4 | 8.75 – 8.9 |
| D | 6.0 – 6.24 | 9.0 – 10.9 |
| F | ≤ 6.0 | ≥ 11 |
 
**Dissolved Oxygen** (mg/L):
 
| Grade | Range |
|---|---|
| A | ≥ 15 |
| B | 6 – 14.9 |
| C | 5 – 5.9 |
| D | 4 – 4.9 |
| F | < 4 |
 
**Conductivity** (µS/cm) — thresholds differ by bioregion:
 
| Grade | Bluegrass Bioregion | Other Bioregions |
|---|---|---|
| A | < 300 | < 100 |
| B | 300 – 499 | 100 – 299 |
| C | 500 – 649 | 300 – 499 |
| D | 650 – 799 | 500 – 799 |
| F | ≥ 800 | ≥ 800 |
 
**E. coli** (CFU / 100 mL):
 
| Grade | Range |
|---|---|
| A | < 130 |
| B | 130 – 239 |
| C | 240 – 699 |
| D | 700 – 2,399 |
| F | > 2,400 |
 
---
 
## Biological (`wwky_biological_*.csv`)
 
A macroinvertebrate ("stream bug") survey. Presence/absence of indicator organisms
is used to score water quality, since different taxa tolerate different levels of
pollution.
 
| Column | Units / Values | Description |
|---|---|---|
| `status` | text | Record status (e.g. `finalized`). |
| `start_time` | time | Time the survey began. |
| `habitatzone_*` | TRUE / FALSE | Which in-stream habitat zones were sampled (`riffle`, `leafpacks`, `woodydebris`, `pools`, `undercutbanks`, `submergedplants`). |
| `macroinvertebrate_*` | TRUE / FALSE | Whether each macroinvertebrate taxon was observed. Taxa are weighted by their sensitivity to pollution when computing the score. |
| `weather_flow` | code | Weather/flow condition at the time of the survey. |
| `other_observations` | text | Field notes recorded by the volunteers. |
| `biological_water_quality_score` | 1.00 – 4.00 | Weighted biological index (higher = healthier). |
 
**Interpreting `biological_water_quality_score`:**
 
| Score | Rating |
|---|---|
| 3.26 – 4.00 | Good |
| 2.51 – 3.25 | Fair |
| 1.76 – 2.50 | Marginal |
| 1.00 – 1.75 | Poor |
 
The `macroinvertebrate_*` columns cover: mussels (native), stoneflies,
caddisflies (case-building and net-spinning), mayflies, water pennies, water snipe
flies, riffle beetles, operculate/non-operculate snails, hellgrammites, clams &
mussels (non-native), crayfish, dragonflies, damselflies, flatworms, midges,
alderflies, scuds, sowbugs, leeches, aquatic worms, black fly larvae, cranefly
larvae, and other aquatic beetles.
 
**Learn more:** see the [Biological Assessment training](https://www.kywater.org/training/biological-assessment)
page for how the survey is run and how the score is calculated.
 
---
 
## Habitat (`wwky_habitat_*.csv`)
 
A visual habitat assessment. Nine physical characteristics are each rated 1–4 and
summed. Surrounding land use is also recorded.
 
| Column | Units / Values | Description |
|---|---|---|
| `status` | text | Record status (e.g. `finalized`). |
| `start_time` | time | Time the assessment began. |
| `landuse_*` | TRUE / FALSE | Land uses observed around the site (`industrial`, `downtown`, `suburban`, `commercial`, `openspace`, `agriculture`). |
| `landuse_other` | text | Free-text "other" land use. |
| `physicalassessment_vegetation` | 1 – 4 | Streamside vegetative cover. |
| `physicalassessment_channelalteration` | 1 – 4 | Degree of channel alteration. |
| `physicalassessment_embeddedness` | 1 – 4 | Embeddedness of streambed substrate. |
| `physicalassessment_erosion` | 1 – 4 | Bank erosion. |
| `physicalassessment_macroinvertebrates` | 1 – 4 | Macroinvertebrate habitat. |
| `physicalassessment_fish` | 1 – 4 | Fish habitat/cover. |
| `physicalassessment_riparianwidth` | 1 – 4 | Riparian buffer width. |
| `physicalassessment_bankstability` | 1 – 4 | Bank stability. |
| `physicalassessment_velocitydepth` | 1 – 4 | Velocity/depth variety. |
| `other_observations` | text | Field notes recorded by the volunteers. |
| `physical_assessment_score` | 9 – 36 | Sum of the nine ratings (higher = better habitat). |
 
**Interpreting `physical_assessment_score`:**
 
| Score | Rating |
|---|---|
| 30 – 36 | Good |
| 23 – 29 | Fair |
| 16 – 22 | Marginal |
| ≤ 15 | Poor |
 
**Learn more:** see the [Habitat Assessment training](https://www.kywater.org/training/habitat-assessment)
page for details on each metric and how the score is calculated.
 
---
 
*Kentucky Watershed Watch is a volunteer-driven program. These data are collected by
trained citizen scientists and are intended for screening and educational use.*