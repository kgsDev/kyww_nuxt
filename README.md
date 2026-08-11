# Kentucky Watershed Watch (KYWW) — Data Portal

A water quality monitoring data portal for Kentucky Watershed Watch volunteers, trainers, hub managers, and administrators. This Nuxt 3 application provides field data entry, interactive mapping, volunteer recognition, and public data access for citizen-science stream monitoring across Kentucky.

**Production:** [kyww.uky.edu](https://kyww.uky.edu) · **Program:** [kywater.org](https://kywater.org)

---

## 🌊 About the Project

Kentucky Watershed Watch is a citizen science program that empowers volunteers to monitor water quality in Kentucky streams. This portal is the central hub for:

- **Stream chemistry sampling** — pH, dissolved oxygen, temperature, conductivity, E. coli, turbidity, transparency
- **Biological assessments** — macroinvertebrate surveys scored on a weighted 1.00–4.00 index
- **Habitat assessments** — nine-metric physical stream condition evaluation
- **Site & hub management** — PostGIS-backed site registry with ArcGIS mapping
- **Volunteer management** — registration, training certification tracking, equipment history
- **Recognition** — personal achievement badges and public leaderboards
- **Public data access** — GeoJSON API and curated CSV exports

---

## 🛠️ Technology Stack

| Layer | Technology |
|---|---|
| Framework | Nuxt 3, Vue 3, TypeScript |
| UI | Nuxt UI, Tailwind CSS |
| Backend / CMS | Directus (self-hosted) |
| Database | PostgreSQL + PostGIS |
| Mapping | ArcGIS JavaScript API |
| Charts | Chart.js |
| Auth | Directus auth + policy/role model |
| Email | SendGrid |
| Bot protection | Google reCAPTCHA v2 (invisible) |
| Hosting | Docker + Nginx on Ubuntu |

---

## 🏗️ Project Structure

The application was flattened out of its original `layers/portal/` Nuxt-layer nesting into the project root to reduce path depth. Portal pages now live directly under `pages/portal/`.

```
/www/prod/kyww_nuxt/
├── pages/
│   ├── portal/
│   │   ├── index.vue                  # Sampler dashboard (badges, recent samples)
│   │   ├── sample/index.vue           # Stream chemistry data entry
│   │   ├── sample/index_mobile.vue    # Mobile-optimized stream entry
│   │   ├── biological/index.vue       # Biological assessment data entry
│   │   ├── habitat/index.vue          # Habitat assessment data entry
│   │   ├── sites/MapSelector.vue      # Map-based site picker
│   │   ├── hub/hub-add.vue            # Hub create/edit
│   │   └── users/index.vue            # User management
│   └── api/api-doc.vue                # Public API documentation page
├── components/
│   ├── base/
│   │   └── LoginForm.vue              # Explicit reCAPTCHA render + watchdog
│   ├── RecognitionBoards.vue          # Public leaderboards
│   ├── DashboardBadges.vue            # Personal badge display
│   ├── DataExportPanel.vue            # Shared date-range CSV export UI
│   ├── PolicyGuard.vue                # Declarative route/page access wrapper
│   └── PhotoUpload.vue                # Field photo attachment
├── composables/
│   ├── useKYWWMap.ts                  # Authenticated portal map
│   ├── usePublicKYWWMap.ts            # Public-facing map
│   ├── useBadges.ts                   # Recognition badge logic
│   └── useRBAC.ts                     # Role/policy/training access control
├── server/
│   ├── api/
│   │   ├── wwky-data.ts               # Public GeoJSON API (4 modes)
│   │   ├── geojsonsites.ts            # Site GeoJSON
│   │   ├── recognition.ts             # Leaderboard aggregation (cached)
│   │   ├── hubs.ts                    # Hub GeoJSON / basin / county rollups
│   │   ├── verify-captcha.post.ts     # reCAPTCHA siteverify proxy
│   │   └── export/
│   │       ├── public-samples.get.ts  # Public CSV export (no PII)
│   │       └── participation.get.ts   # Admin CSV export (PII, auth required)
│   ├── plugins/
│   │   └── check-captcha-config.ts    # Boot-time config warning
│   └── utils/config.ts                # Runtime + DB config, env switching
└── nuxt.config.ts
```

---

## ✨ Key Features

### Data Entry Forms

All three form types share the same shell: `PolicyGuard` wrapper, map-based site selection, multi-sampler attribution, participant/effort tracking, photo upload, validation modals, and an edit mode (`?edit=<id>`) with per-record permission checks.

- **Stream chemistry** (`/portal/sample`) — full water quality panel with lookup-coded rainfall, weather, and flow observations. A mobile-optimized variant exists for field use.
- **Biological** (`/portal/biological`) — macroinvertebrate identification with automatic index scoring.
- **Habitat** (`/portal/habitat`) — nine-metric physical condition rubric with automatic total and rating.

#### Scoring rubrics

**Biological** — weighted average, **not** a raw sum. Range 1.00–4.00.

| Rating | Score |
|---|---|
| Poor | 1.00 – 1.75 |
| Marginal | 1.76 – 2.50 |
| Fair | 2.51 – 3.25 |
| Good | 3.26 – 4.00 |

**Habitat** — sum of 9 metrics, each scored 1–4.

| Rating | Score |
|---|---|
| Poor | ≤ 15 |
| Marginal | 16 – 22 |
| Fair | 23 – 29 |
| Good | ≥ 30 |

### Recognition & Badges

**`DashboardBadges.vue` + `useBadges.ts`** — personal recognition on the sampler dashboard:

- **Training & Roles** — Field Chemistry, R-Card/E. coli, Biological, Habitat certifications; Trainer, Hub Manager, and Basin Leader role badges (only shown when held).
- **Sampling Disciplines** — "Complete Sampler" progression across all three sample types.
- **Seasonal Champion** — participation in all three core sampling months (May, July, September).
- **Super Sampler** — *depth* tiers based on samples at a single site where the user was **lead sampler**: Great Start (3), Making Waves (6), Dedicated Sampler (9), Super Sampler (12).
- **Site Explorer** — *breadth* tiers based on distinct sites sampled, counting **any participation**: Branching Out (2), Stream Roamer (3), Creek Explorer (5), Watershed Warrior (7).

> The lead-only vs. all-participation distinction is architectural, not incidental. `useBadges` issues separate fetches for each; don't collapse them.

**`RecognitionBoards.vue` + `/api/recognition`** — public leaderboards for top counties, basins, hubs, and sites, with an optional `?year=YYYY` filter. Counts aggregate stream, biological, and habitat samples. Rows are clickable to zoom the map. Results are cached server-side for 15 minutes.

County attribution is resolved in PostGIS: a `ky_counties` table holds county polygons and centroids, and a `set_wwky_site_county` trigger stamps `wwky_sites.county` on insert/update. Leaderboard county rollups read that stamped column, then join centroids for map zoom.

### Data Export

`DataExportPanel.vue` provides one shared date-range picker (All / YTD / 12m / 24m / 90d / custom) driving one or more download buttons.

| Endpoint | Access | Contents |
|---|---|---|
| `/api/export/public-samples` | Public | Sample results + site, basin, county, lat/lon. **No PII.** |
| `/api/export/participation` | Admin only | Per-sampler totals with name, email, hub. **Contains PII.** |

`public-samples` accepts `?type=stream\|biological\|habitat&from=&to=[&site=]`. Stream exports use curated columns with lookup codes decoded to text; biological and habitat export every scientific column dynamically, with internal and participant-effort columns stripped. All three share the same trailing site block so headers align across files.

`participation` verifies the caller server-side against Directus `/users/me` using their own token (bearer header preferred, auth cookie fallback) and requires an admin role or policy. It never trusts a client-side claim.

### Interactive Mapping

Two composables, deliberately separate: `useKYWWMap.ts` for the authenticated portal and `usePublicKYWWMap.ts` for public pages.

- Click-to-select sampling site assignment on data entry forms
- Historical sample display with Chart.js time series in site detail views
- Hub network, basin, and county boundary layers
- Site search by ID, stream name, and description

### Access Control

`useRBAC.ts` layers three checks: Directus **role**, Directus **policy**, and **training certification**. Route configuration is a flat ordered list matched by prefix, with an `exact` escape hatch.

| Role | Access |
|---|---|
| Public | Public map, public data, API docs |
| Sampler | Data entry for certified sample types |
| Trainer | Sampler access + training management |
| Hub Manager | Regional coordination and user management |
| Administrator | Full system access; bypasses all training gates |

Training certifications (Field Chemistry, R-Card, Biological, Habitat) expire on a **3-year cycle** and gate the corresponding data entry form.

> ⚠️ **Ordering matters in `accessConfig`.** Because matching uses `find()` with `startsWith()`, trailing-slash view routes (`/portal/biological/`) must be listed *above* the training-gated form routes (`/portal/biological`). Paths are also normalized to strip trailing slashes so a view page can't be mistaken for a form and inherit — or evade — a training gate.

### Login Hardening

`LoginForm.vue` renders reCAPTCHA v2 explicitly (rather than relying on auto-render) with a watchdog timeout, and surfaces a specific, actionable error when tracking prevention in Edge or Brave blocks the widget.

`verify-captcha.post.ts` wraps Google's siteverify call in a 5-second `AbortController` timeout and distinguishes three outcomes:

| Branch | Behavior |
|---|---|
| **Rejected** — Google explicitly failed the token | Fail closed. Login blocked. |
| **Outage** — timeout, network error, or bad HTTP status | `FAIL_OPEN_ON_OUTAGE = true` → login proceeds, `degraded: true` logged. |
| **Misconfig** — `RECAPTCHA_SECRET_KEY` missing | `FAIL_OPEN_ON_MISCONFIG = true` → login proceeds, logged loudly. |

**This is a deliberate availability-over-strict-enforcement tradeoff.** A Google outage or a forgotten environment variable should not lock every volunteer out of the portal. Bot protection is silently disabled in those windows, so the degraded state is logged in the browser console *and* on the server, and `server/plugins/check-captcha-config.ts` prints a loud boot-time banner if the secret key is absent. If you flip either flag to `false`, you are choosing to trade availability for enforcement — make that call knowingly.

---

## 🔌 Public API

Full interactive docs live at `/api/api-doc`.

### `GET /api/wwky-data`

Returns GeoJSON. Select behavior with `?mode=`:

| Mode | Returns |
|---|---|
| `sites` | All monitoring sites as point features |
| `latest` | Sites with their most recent sample and min/max/avg summaries |
| `nested` | Sites with all samples nested per feature (`&limit=` caps samples per site) |
| `flat` | Individual samples as separate features (`&site=`, `&from=`, `&to=`, `&limit=`) |

```bash
curl "https://kyww.uky.edu/api/wwky-data?mode=latest"
curl "https://kyww.uky.edu/api/wwky-data?mode=nested&limit=50"
```

### `GET /api/geojsonsites`

Site geometry and attributes as GeoJSON — the lighter-weight endpoint for map layers and ArcGIS Online integration.

### `GET /api/recognition`

Leaderboard JSON. Optional `?year=YYYY` and `?limit=` (max 25, default 5). Cached 15 minutes.

**Consumers:** please cache responses locally, use the narrowest mode that satisfies your use case, apply filters in `flat` mode, and handle nulls — not every sample carries every measurement.

---

## 🚀 Getting Started

### Prerequisites

- Node.js 18+
- Docker (for the Postgres/PostGIS and Directus containers)
- Access to a Directus instance
- ArcGIS API access

### Local containers

| Container | Port |
|---|---|
| `postgis_prod` | 5433 |
| `postgis_dev` | 5434 |
| `directus_prod` | 8056 |
| `directus_dev` | 8057 |

`server/utils/config.ts` switches Directus URLs and DB ports on `NODE_ENV`. In development it targets `localhost:8057` and DB port `5434`.

> ⚠️ Raw Postgres connections opened outside `getDbConfig()` default to production (port **5433**). Always route through `getDbConfig()`.

### Installation

```bash
git clone [repository-url]
cd kyww_nuxt
npm install
```

### Environment

Create `.env` in the project root:

```env
# Directus
DIRECTUS_URL=
DIRECTUS_SERVER_TOKEN=
NUXT_PUBLIC_DIRECTUS_URL=

# Database
DB_CLIENT=pg
DB_HOST=localhost
DB_PORT=5433
DB_PORT_DEV=5434
DB_USER=
DB_PASSWORD=
DB_DATABASE=

# Directus role IDs
DEVADMIN_ROLE_ID=
WWKYADMIN_ROLE_ID=
STANDARD_ROLE_ID=
WEB_API_ROLE_ID=

# Directus policy IDs
FULLADMIN_POLICY_ID=
WWKYADMIN_POLICY_ID=
HUB_POLICY_ID=
TRAINER_POLICY_ID=
LEADER_POLICY_ID=
SAMPLER_POLICY_ID=
PUBLIC_POLICY_ID=

# Third-party services
EMAIL_SENDGRID_API_KEY=
RECAPTCHA_SECRET_KEY=
RECAPTCHA_PUBLIC_KEY=
GOOGLE_MAPS_API_KEY=
MAPBOX_ACCESS_TOKEN=
GTM_ID=
FILE_STORAGE_MOUNT=
```

Role and policy IDs are not decorative — `useRBAC`, `useBadges`, and the admin export guard all read them from `runtimeConfig.public`. A missing ID silently degrades to "no access" or "badge never earned."

### Run

```bash
npm run dev     # http://localhost:3000  (portal at /portal)
npm run build
```

Production is served on port 3001 behind Nginx.

> ⚠️ Build OOM: `--max-old-space-size` must leave headroom for the concurrently running Docker containers. Sizing it to the full host RAM will fail the build.

---

## 📈 Development Notes & Gotchas

Hard-won specifics that are easy to rediscover the expensive way.

### Tailwind

All Tailwind classes must be **complete literal strings**. The JIT compiler scans source text and cannot see `bg-${color}-50`. Medal/rank colors, badge colors, and swatches are always written as full literals in lookup maps — see `COLOR_CLASSES` in `DashboardBadges.vue`.

### ArcGIS

- `Map.addMany()` throws on `null` — always `.filter(Boolean)` the array first.
- Layer order in `addMany()` **is** z-order: first element renders at the bottom.
- The ArcGIS HTML sanitizer strips `href` attributes. Popups with links must use **DOM-node-returning content functions**, not HTML strings.
- `.esri-button` styling applies only to actual `<button>` elements.

### Directus

- Use `readUsers()` — not `readItems('directus_users')` — for the users collection.
- Large `_in` filter arrays exceed GET querystring limits. Fetch broadly and filter client-side against an in-memory `Set` or `Map`. This is the standard pattern here, not a workaround.
- `user_created` auto-population on some collections causes 400s when posting via a service token. Disable it on the collection in the Directus admin.

### PostGIS / Docker

- Do **not** pass `-t` to `docker exec` when piping `pg_dump` — it corrupts the binary stream.
- `docker exec ... sudo killall node` kills host-visible container processes. Be specific.

### Nuxt

- Portal pages are client-rendered (`ssr: false`) because auth is client-side.
- When moving files between layers, keep move commits free of content edits so Git rename detection works.
- The `~` alias reparents when files move out of a layer context — update explicit import paths accordingly.
- Stable assets (logos, etc.) belong in `public/` and are referenced as `/filename`, avoiding Vite content-hash inconsistencies across nested routes.

---

## 🐛 Known Issues

- **`PortalSearch.vue`** still references deleted `os_*` collections in the ⌘K command palette — a leftover from the Agency OS template. Search results from that palette are unreliable.
- Additional Agency OS template remnants (CRM, billing, blog, marketing page-builder types) remain in `types/schema.ts` and are being removed incrementally.

---

## 🗺️ Roadmap

- Continued Recognition/leaderboard UI refinement
- Ongoing removal of Agency OS template remnants
- Public-facing ArcGIS Online integration built on the existing `/api/geojsonsites` and `/api/wwky-data` endpoints

---

## 📊 Data Flow

1. **Registration** — volunteers sign up through the invitation system
2. **Training** — users assigned to training tracks; certifications recorded in `training_history`
3. **Site selection** — map-based selection against the `wwky_sites` registry
4. **Collection** — field sampling via mobile-optimized forms
5. **Validation** — real-time form validation and quality checks
6. **Storage** — Directus/PostgreSQL, with PostGIS county stamping on write
7. **Recognition** — badges and leaderboards computed from stored samples
8. **Publication** — public maps, GeoJSON API, and CSV exports

### Core Directus collections

`base_samples` · `biological_samples` · `habitat_samples` · `wwky_sites` · `wwky_hubs` · `sampler_data` · `training_history` · `equipment_history` · `ky_counties`

---

## 🤝 Contributing

1. Follow Vue 3 / Nuxt 3 conventions already established in the codebase
2. Maintain mobile responsiveness — these forms are used in the field, often on poor connections
3. Test data validation thoroughly; bad data is expensive to correct downstream
4. Prefer targeted fixes over rewrites
5. Respect the availability-over-strict-enforcement posture, and make any change to it explicit
6. Keep Tailwind classes as literals
7. Maintain accessibility standards

---

## 📞 Support

- **Program:** [kywater.org](https://kywater.org) · contact@kywater.org
- **Data portal:** [kyww.uky.edu](https://kyww.uky.edu)
- **API docs:** [kyww.uky.edu/api/api-doc](https://kyww.uky.edu/api/api-doc)

---

## 📄 License

GNU General Public License v3.0 or later. See `LICENSE` in the project root.

---

**Kentucky Watershed Watch** — Empowering citizens to protect Kentucky's water resources through community-based monitoring and education.