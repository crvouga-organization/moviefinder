# MovieFinder

Implement the requirements in [SPEC.md](SPEC.md). Read [README.md](README.md) and the relevant docs before changing domain behavior.

Read [infrastructure](docs/infrastructure.md) and [OIDC setup](docs/oidc.md) before changing hosting. The original MovieFinder must stay offline. Keep its accounts, stored data, recovery material, domain registrations and DNS intact. Keep `hosting.json` provider-neutral. The shared workflow in `crvouga-organization/personal` owns hosting and deployment code. Call it only for validation on pull requests and manual dispatch with read-only contents access and no secrets. Never add a deployment path. Production migrations require manual approval on main, dedicated credentials and a verified target. Never reuse another application's resources or route ordinary development or tests to production.

Local development and default isolated database tests use `embedded-postgres`. `bun run dev` starts a loopback-only PostgreSQL cluster under ignored `.local/`, applies Atlas migrations, and stops the cluster with the dev servers while preserving data. Local commands ignore inherited DATABASE_URL. db:check/db:migrate/db:status/db:drift target embedded PostgreSQL. Never copy local credentials or data into source, images, or deployed environments. `bun run test:local-database` verifies persistence and shutdown in an isolated temporary directory.

Use `bun run check` for native TypeScript checking, Oxlint, Oxfmt, and fast deterministic tests through Vite+. Use `bun run build`, `bun run test:integration`, and `bun run test:e2e` for the appropriate verification layer. Integration/browser scripts create isolated temporary embedded PostgreSQL unless a validated loopback TEST_DATABASE_URL is supplied. Never use DATABASE_URL for automated tests.

When debugging local slowness or runtime behavior, read `bun run telemetry` (see docs/observability.md) and reproduce with `bun run perf` before guessing. Telemetry is development-only and must stay free of secrets and personal data.

Atlas exclusively owns migrations. Update atlas/schema.sql and generate a migration with Atlas; keep Drizzle definitions aligned. No Drizzle Kit or Better Auth migration runner. Commit atlas.sum with migrations. Keep schema allocation outside application migrations.

All TMDB HTTP requests belong in entity-store-sync. Preserve source JSON separately from normalized client projections. Never treat a locally matching subset as a complete provider result page. All server entities live in TanStack DB query collections. Use Hono RPC commands with optimistic transactions and stable operation IDs. Do not introduce parallel component caches of entities, spinning indicators, or private posts/profiles. All reads are public; interactions require a session.

Preserve commit ordering of durable events and atomicity with mutations. Catalog posts are derived deterministically from source records; keep their IDs stable. Likes and follows toggle with newer versions, never removals. Feed ordering is append-only. Verify permission boundaries on the backend.

Secrets must never appear in source, output, images, artifacts, test evidence, or documentation. Runtime configuration is environment-based. Production runs one Bun server and accepts only its explicitly configured origins, with independent host-only authentication cookies and exact registered callbacks.

## UI changes

Read [docs/ui.md](docs/ui.md) before UI work. React and Mantine are the only UI
system. Use the central theme/provider and established shell, page headers, forms
and states. Search official Mantine documentation before unfamiliar interactions;
compose Mantine components before adding abstractions. Use existing defaults and
tokens; do not invent sizes, colors, radii, primitives or styling dependencies.
Custom CSS requires a documented Mantine limitation in docs/ui.md and a narrow
architecture-check exception. Preserve accessibility, responsive behavior,
nonspinning feedback, route contracts and canonical entity state. Keep product
copy neutral and concise. Run check/build and relevant browser/integration checks.
Reserve loading/data/empty/error geometry, keep viewport and Mantine scrollbar
gutters permanent, and keep existing rows and controls anchored as data arrives.
Run the layout-stability browser suite; never round or tolerate away microshifts.

## PR attestations

Handle PR attestations autonomously. Inspect the diff and gather available evidence. Update only truthful claims. If evidence, access, or sign-off is unavailable, leave the claim unchecked, document the precise blocker, and continue independent work. Never fabricate evidence or bypass a gate, and never ask the user to provide evidence solely to clear an attestation gate.
