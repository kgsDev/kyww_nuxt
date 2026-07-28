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

---

*Kentucky Watershed Watch is a volunteer-driven program. These data are collected by
trained citizen scientists and are intended for screening and educational use.*
