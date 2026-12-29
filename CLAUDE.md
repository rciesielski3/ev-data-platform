# EVSource - Project Instructions

## Project Context
EVSource (https://evsource.pl) is a proprietary platform for data on Polish EV charging infrastructure (EIPA / UDT) and EV models (OpenEV Data). The repository is publicly visible: keep operational detail, identifiers and secrets out of tracked files.

Operational notes (database, migrations, scheduled jobs) are in `CLAUDE.local.md`, which is gitignored and may be absent in a fresh clone or worktree (in a worktree, read the copy in the main checkout). Read it, if present, before touching the database, imports, cron routes or workflows.

## License & Documentation
- **License is proprietary.** Do not add MIT or any open-source license or wording.
- **`README.md` stays narrow:** what the product is, what it delivers, data sources, owner, license. No implementation details.
- **`docs/` and `runbooks/` are local-only:** never commit them or link to them from tracked files.

## Tech Stack
- Next.js 15 (App Router), React 19, TypeScript, Node 22
- Prisma 6, PostgreSQL with PostGIS
- Tailwind CSS 3, next-intl (`messages/en.json`, `messages/pl.json`)
- Leaflet + OpenStreetMap tiles (client-only)
- Validation: validator functions in `src/lib/validators/`; Zod is used only for the lead form
- Vitest
- Hosting on Vercel; imports are scheduled by GitHub Actions

## Architecture & Boundaries
- **Import pipeline:** each source in `src/lib/sources/{eipa,openev}/` follows fetch -> normalize -> validate -> upsert, orchestrated by its `importer.ts`. Entry points are `npm run import:*` (`src/server/jobs/`) and `/api/cron/import-*`.
- **Idempotency is load-bearing:** stations and operators upsert on `[sourceName, sourceRecordId]`; connectors are deleted and recreated per station. The EIPA import also re-keys and prunes stations. Never change this logic without confirming re-imports stay non-duplicating.
- **Source attribution:** never drop `sourceName`, `sourceRecordId`, `sourceUrl` or `rawPayload` in import/normalize code.
- **Server/client boundary:** pages are server components by default. `"use client"` files must not import Prisma or `src/lib/db/`.
- **Data reads:** prefer cached queries in `src/lib/db/` and `revalidate` over `force-dynamic`. New database-backed reads must respect the guard in `src/lib/budget/`.
- **Feature logic** lives in `src/features/<domain>/` as pure functions; `src/app/**/page.tsx` stays focused on data fetching and JSX.
- **No user accounts or payments** exist in the codebase. There is a contact/lead form and several API routes under `src/app/api/`.

## Safety
- Import jobs call live external APIs (no sandbox) and write to whatever `DATABASE_URL` points at.
- Confirm the `DATABASE_URL` target before any import, `db:push` or migration. Ask the user before destructive queries, bulk writes or large re-imports.

## Conventions
- Named exports and arrow-function consts in new `src/lib/` and `src/features/` code. Default exports only where Next.js requires them.
- No comments unless omitting one would genuinely confuse a reader (hidden constraint, subtle invariant, external-API quirk).
- No premature abstraction: small, single-purpose modules.
- Styling: Tailwind utilities plus the shared classes in `globals.css` (`.card`, `.muted`, `.badge`, `.page-shell`, `.field-control`).
- Tests: colocate `*.test.ts` with the module; test exported pure functions directly, not through pages.

## Git & PR Workflow
- **Review and tests before PRs:** code review completed with findings addressed and the full test suite passing. Never open a PR with unreviewed or failing code.
- **KISS and DRY:** the simplest implementation that solves the actual problem; reuse existing helpers.
- **Smallest correct increment:** ship it quickly, no gold-plating or scope creep.
- **Conventional Commits** for commit subjects and PR titles (`feat:`, `fix:`, `refactor:`, `chore:`, `docs:`); matching branch prefixes (`feat/`, `fix/`, `chore/`).
- **No AI-tool names:** never include "claude", "codex" or any AI-tool name in a branch name or commit subject.

## Scripts
- `npm run dev` / `build` / `start`
- `npm run validate` (lint, typecheck, test, build); `validate:quick` skips the build
- `npm run lint`, `typecheck`, `test`, `test:watch`, `test:coverage`, `knip`, `verify:secrets`
- `npm run db:generate`, `db:push`, `db:migrate`, `db:studio`
- `npm run import:eipa`, `import:eipa:test` (limited, skips pruning), `import:openev`, `import:all`
- `npm run fallback:refresh`, `snapshot:backfill`
