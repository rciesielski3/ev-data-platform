# EV Data Platform

Open-source platform for collecting, normalizing and exploring electric vehicle and charging infrastructure data.

Built with Next.js, TypeScript, Prisma, PostgreSQL and PostGIS.

[![CI](https://github.com/rciesielski3/ev-data-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/rciesielski3/ev-data-platform/actions/workflows/ci.yml)
[![Quality Gates](https://github.com/rciesielski3/ev-data-platform/actions/workflows/quality.yml/badge.svg)](https://github.com/rciesielski3/ev-data-platform/actions/workflows/quality.yml)

**Live demo:** <https://ev-data-platform.vercel.app> (Polish UI by default, with an EN switch)

## Screenshots

| Charging station map | Station search |
| --- | --- |
| ![Interactive Leaflet map of EV charging stations in Poland with clustered markers and a results list](docs/images/map-view.jpg) | ![Charging station search page with filters for city, connector, minimum power and operator](docs/images/station-search.png) |

![Charging insights dashboard showing station, connector and known-power totals, top operators and connector distribution](docs/images/insights-dashboard.png)

---

## Features

### EV Models

- Import EV models from OpenEV Data
- Normalize vehicle specifications
- Store battery, range and charging information
- Preserve source attribution

### Charging Infrastructure

- Import charging stations from EIPA (UDT Poland)
- Normalize station, operator and connector data
- Store geospatial coordinates
- Search stations by text, location, connector, power and operator
- Explore grouped charging stations on an OpenStreetMap-powered map with province, connector and minimum-power filters
- Open station detail pages with source, freshness, coordinate and connector metadata
- Hide technical EIPA operator identifiers from user-facing operator suggestions
- Resolve EIPA operator names via a live operator registry lookup, falling back to the pool operator name
- Show operating hours and accessibility details on station detail pages when present in the imported EIPA payload
- Support future enrichment from additional sources

### Data Usability

- Connector knowledge pages for CCS2, Type 2, CHAdeMO and unknown connector records
- Connector images stored in `public/connectors` with an unknown fallback image
- AC/DC badges, normalized connector labels and lightweight connector tooltips
- Charging insights dashboard for top operators, connector distribution, strongest stations and province coverage
- Per-station data quality: a completeness score (present/missing fields) and a freshness indicator (fresh/stale/unknown), shown as a compact badge on the station list and a full breakdown on station detail pages
- Province comparison page with station/connector counts, HPC coverage, power stats and top operators per province
- Operator comparison page with station count, province coverage and average/max power, using normalized operator names
- Infrastructure coverage page highlighting lowest/highest station-count provinces, lowest HPC-coverage provinces and the network-wide connector power availability ratio
- CSV/JSON export endpoints for province and operator comparison tables

### Searchable MVP

- Public status homepage with import counts and latest ingestion runs
- Searchable EV catalog with paginated vehicle cards
- Vehicle detail pages with battery, range, charging and source metadata
- Charging station search with connector, power, operator and freshness details
- Visible station data freshness copy, for example `Stacje: EIPA / UDT Poland, ostatni import Jun 18, 2026`
- Source links are rendered only when they use safe `http` or `https` URLs

### Data Pipeline

- Automated imports
- Idempotent upserts
- Validation layer
- Import tracking and ingestion history

---

## Tech Stack

- Next.js 15
- TypeScript
- Prisma
- PostgreSQL
- PostGIS
- Tailwind CSS
- Leaflet with OpenStreetMap tiles

---

## Data Sources

### EV Models

- OpenEV Data

### Charging Infrastructure

- EIPA (UDT Poland)

Additional data providers may be integrated in the future.

---

## Local Development

```bash
# Install dependencies
npm install

# Set up environment (copy .env.example and configure DATABASE_URL at minimum)
cp .env.example .env

# Set up database and seed with data
npm run db:push
npm run import:all

# Start development server
npm run dev
```

Application will be available at `http://localhost:3000`.

### Environment Setup

See [`.env.example`](./.env.example) for the variables the app reads (`DATABASE_URL` is the minimum for local development).

### Commands

| Command                    | Purpose                                          |
| -------------------------- | ------------------------------------------------ |
| `npm run dev`              | Start development server                         |
| `npm run build`            | Build for production                             |
| `npm run lint`             | Run ESLint                                       |
| `npm run typecheck`        | Run TypeScript check                             |
| `npm run test`             | Run Vitest suite                                 |
| `npm run test:coverage`    | Run Vitest with V8 coverage report               |
| `npm run validate`         | Full validation: lint + typecheck + test + build |
| `npm run db:push`          | Sync database schema                             |
| `npm run db:studio`        | Open Prisma Studio                               |
| `npm run import:all`       | Import all data sources                          |
| `npm run import:eipa`      | Import EIPA charging stations                    |
| `npm run import:eipa:test` | Import EIPA with limit (for testing)             |
| `npm run import:openev`    | Import OpenEV models                             |

---

## Testing Strategy

- **Runner:** Vitest (`environment: node`), configured in `vitest.config.ts`; `vitest.setup.ts` is the shared setup file.
- **Scope:** unit tests co-located with the code as `*.test.ts` under `src/lib`, `src/features`, `src/server/jobs`, `src/components` and `src/app` (API route handlers and one page module). They cover validators, normalizers, EIPA/OpenEV source handling, search and filter logic, snapshots, SEO helpers, caching and config checks. There are no browser or end-to-end tests.
- **Current numbers** (`npm run test:coverage`, 2026-12-10): 102 test files, 1033 tests, all passing. V8 coverage over `.ts` files in `src/lib` and `src/features` is about 89% statements, 80% branches and 88% functions. Coverage is uneven: validators and snapshots are near 100% and the EIPA importer is about 83% lines, while the OpenEV fetcher and importer are mostly untested (roughly 10% lines), as they need a live database and upstream APIs.
- **CI:** [`ci.yml`](.github/workflows/ci.yml) runs lint, typecheck, `npm run test` and the production build on every pull request and push to `main`, plus a non-blocking `npm audit` and a gitleaks secret scan. [`quality.yml`](.github/workflows/quality.yml) runs `prisma validate`, knip (unused files/dependencies) and a Conventional Commits check on PR titles. Coverage is reported locally; CI does not enforce a threshold.
- **Locally:** `npm run validate:quick` (lint + typecheck + tests) or `npm run validate` (adds the build).

---

## API Endpoints

### Data & Status

| Endpoint                 | Method | Purpose                                                                                        | Query Params                         |
| ------------------------ | ------ | ---------------------------------------------------------------------------------------------- | ------------------------------------ |
| `/api/status`            | GET    | Platform status: EV model count, charging station count, latest 5 ingestion runs               | None                                 |
| `/api/exports/provinces` | GET    | Province comparison table (station/connector counts, HPC coverage, power stats, top operators) | `format` = `csv` (default) or `json` |
| `/api/exports/operators` | GET    | Operator comparison table (station count, province coverage, average/max power)                | `format` = `csv` (default) or `json` |

### Protected (Cron/Manual Imports)

| Endpoint                  | Method | Purpose                              | Auth                                                                                |
| ------------------------- | ------ | ------------------------------------ | ----------------------------------------------------------------------------------- |
| `/api/cron/import-eipa`   | GET    | Trigger EIPA charging station import | `Authorization: Bearer <CRON_SECRET>` (production) or unauthenticated (development) |
| `/api/cron/import-openev` | GET    | Trigger OpenEV model import          | `Authorization: Bearer <CRON_SECRET>` (production) or unauthenticated (development) |

**Note:** Imports run via GitHub Actions on a schedule. These endpoints support manual/on-demand triggering (EIPA imports may take 60–75 minutes and exceed typical serverless function limits).

### Web Pages

| Route                | Purpose                                                                                            |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| `/`                  | Status homepage with dataset counts and ingestion freshness                                        |
| `/vehicles`          | Searchable EV catalog with paginated cards                                                         |
| `/vehicles/[id]`     | EV battery, range, charging and source details                                                     |
| `/stations`          | Searchable Polish charging infrastructure                                                          |
| `/stations/[id]`     | Charging station source, freshness and connector details                                           |
| `/map`               | OpenStreetMap charging station map with grouped markers                                            |
| `/connectors`        | Connector knowledge base                                                                           |
| `/connectors/[type]` | Connector details (CCS2, Type 2, CHAdeMO, Unknown)                                                 |
| `/insights`          | Charging infrastructure insights dashboard                                                         |
| `/provinces`         | Province comparison: station/connector counts, HPC coverage, power stats, top operators            |
| `/operators`         | Operator comparison: station count, province coverage, average/max power                           |
| `/coverage`          | Infrastructure coverage rankings (lowest/highest station counts, HPC coverage, power availability) |

---

## Deployment & Configuration

Set environment variables before deployment:

- `DATABASE_URL` (required): PostGIS-enabled PostgreSQL connection (e.g., Neon)
- `CRON_SECRET` (production): Bearer token for import endpoints when `NODE_ENV=production`
- `EIPA_EXPORT_KEY` (optional): EIPA API export key
- `EIPA_IMPORT_LIMIT` (optional): Limit EIPA records fetched (useful for testing)
- `OPENEV_DATA_URL` (optional): Custom OpenEV Data source URL

**Pre-deployment checks:**

```bash
npm run validate
npm run db:push
npm run import:all
```

Then verify: `/`, `/vehicles`, `/stations`, `/map`, `/connectors`, `/insights`, `/provinces`, `/operators`, `/coverage`, `/api/status`, plus sample `/vehicles/[id]` and `/stations/[id]` pages. Confirm `/api/exports/provinces?format=csv`, `/api/exports/operators?format=json`, and import endpoints with `Authorization: Bearer <CRON_SECRET>`.

---

## Performance

See [Performance Audit Report (2026-07-30)](./docs/performance-audit-2026-07-30.md) for Core Web Vitals analysis, bundle size optimization roadmap, and prioritized recommendations to improve FCP/LCP on key pages.

**Key Metrics (as measured in that audit; they may be out of date since later optimizations):**
- **Priority Pages:** `/map` (23.7s load), `/vehicles` (3.6s load), `/trends`/`/coverage`/`/stations` (query timeouts)
- **Optimization Targets:** Lazy-load Leaflet component (Priority 1), paginate vehicles (Priority 2), add database indexes (Priority 3)
- **Expected Impact:** 60-80% reduction in FCP/LCP, all metrics into "Good" range (<2.5s, <0.1 CLS)

---

## Documentation

The [`docs/`](./docs) folder holds project notes rather than user guides:

- [`PROJECT_SOURCE_OF_TRUTH.md`](./docs/PROJECT_SOURCE_OF_TRUTH.md): project overview and decisions
- [`performance-audit-2026-07-30.md`](./docs/performance-audit-2026-07-30.md): Core Web Vitals audit
- [`leaflet-refactor-decision.md`](./docs/leaflet-refactor-decision.md): map component decision record
- [`worktree-policy.md`](./docs/worktree-policy.md) and [`branch-status-2026-07-08.md`](./docs/branch-status-2026-07-08.md): branch and worktree workflow notes
- [`seo/`](./docs/seo): keyword research, locale architecture, Search Console tracking and phase reports
- [`images/`](./docs/images): README screenshots (captured from the live demo)

Operational runbooks live in [`runbooks/`](./runbooks) (Neon backup).

---

## Known Limitations

- Growth trend charts are deferred: there is no historical snapshot data yet, and a single import would only support a misleading single-point trend line.
- EIPA `payment_methods` and `authentication_methods` fields exist in the upstream source but use undocumented numeric codes and are not surfaced anywhere in the app. This is a known limitation, not a bug.
- EIPA operator name resolution was fixed to use a live `operator` registry lookup (falling back to `pool.operator_name`), which resolves most "Unknown operator" cases going forward. Stations imported before this fix still show the old placeholder names until `npm run import:eipa` is re-run to backfill them; this backfill has not been run yet.
- `/coverage` reports infrastructure coverage only. It does not predict demand, plan routes, or normalize by population.

---

## Project Structure

```text
src/
├── app/
├── lib/
│   ├── db/
│   ├── normalizers/
│   ├── sources/
│   │   ├── eipa/
│   │   └── openev/
│   └── validators/
└── server/
    └── jobs/

prisma/
└── migrations/
```

---

## Database

Core entities:

```text
EvBrand
EvModel
EvSpec
EvManualOverride

ChargingStation
ChargingOperator
ChargingConnector

DataSource
IngestionRun
```

PostGIS is used for geospatial support and future location-based queries.

---

## Import Process

```text
Source
  ↓
Fetch
  ↓
Normalize
  ↓
Validate
  ↓
Upsert
  ↓
Store
```

All imports are designed to be idempotent and can be executed repeatedly without creating duplicate records.

---

## Contributing

Issues, discussions and pull requests are welcome.

Before contributing:

- keep implementations simple
- avoid unnecessary abstractions
- preserve source attribution
- prefer maintainable solutions over complex architectures

---

## Disclaimer

This project depends on third-party data providers.

Data accuracy, completeness and update frequency depend on the underlying sources.

Always verify licensing and usage requirements before using imported datasets in commercial products.

---

## 🧑‍💻 Author

Created with 💡 by [**Rafał Ciesielski**](https://github.com/rciesielski3)

- [LinkedIn](https://www.linkedin.com/in/rafa%C5%82-ciesielski-820309100/)
- [GitHub](https://github.com/rciesielski3)
- [Portfolio](https://rciesielski3.dev)

---

## License

MIT

---

Please credit if you reuse it in your own work 🙌

[☕ Buy Me a Coffee](https://buycoffee.to/adateo)

---

## SEO & Search Console Setup

### Google Search Console (GSC)

1. Visit [Google Search Console](https://search.google.com/search-console)
2. Add property: `https://evsource.pl`
3. Verify ownership via DNS record or HTML file
4. Submit sitemap: `https://evsource.pl/sitemap.xml`
5. Monitor Coverage report for indexing status
6. Track Performance metrics (clicks, impressions, CTR, position)
7. Monitor Core Web Vitals in the Experience section

### Bing Webmaster Tools

1. Visit [Bing Webmaster Tools](https://www.bing.com/webmasters)
2. Add site: `https://evsource.pl`
3. Verify via DNS or HTML file
4. Submit sitemap: `https://evsource.pl/sitemap.xml`
5. Monitor Crawl Issues and Index Explorer

### Automated Monitoring

- Daily sitemap pings run via GitHub Actions (`.github/workflows/seo-monitoring.yml`)
- Scheduled for 2 AM UTC to coincide with data imports
- Core Web Vitals tracked via Vercel SpeedInsights integration
- JSON-LD schema markup validates organization structure

### Validation

- JSON-LD schema: [Schema.org Validator](https://validator.schema.org/)
- Core Web Vitals: [PageSpeed Insights](https://pagespeed.web.dev/)
- Sitemap: [XML Sitemap Validator](https://www.xml-sitemaps.com/validate-xml-sitemap.html)
