# Shared infrastructure integration

The authoritative guide is https://www.chrisvouga.dev/llms.txt. Re-fetch it before each infrastructure operation. This repository hosts itself on the shared platform: [`platform.json`](../platform.json) declares its Railway service and `.github/workflows/deploy.yml` deploys it, following the platform's [application contract](https://github.com/crvouga-organization/personal/blob/main/packages/infra/app/README.md). The platform repository keeps no record of this service. This repository never provisions shared Vault/PostgreSQL/Railway/Cloudflare infrastructure, database servers, or control-plane credentials. At the user's request, local development runs an independent embedded PostgreSQL cluster; it never connects to shared PostgreSQL.

## Verified ownership and current boundary

The repository is `crvouga-organization/moviefinder`. Three older MovieFinder services belong to `moviefinder.app-rust`, `moviefinder.app-react`, and `moviefinder.app-clojurescript`. They are separate deployments in their own repositories; preserve them.

Shared development diagnostics read only application catalog metadata through `bun run db:check`. No shared PostgreSQL DDL or write has been performed by this implementation. Automated local database verification uses isolated temporary embedded PostgreSQL clusters, or an explicit validated loopback TEST_DATABASE_URL. An available shared DATABASE_URL is not allocation authorization.

This repository owns the `moviefinder` schema in the shared database in both development and production, with separate environment-selected connection contracts. `MOVIEFINDER_DATABASE_ALLOCATION=moviefinder` in `platform.json` on `main` records that allocation. The existing DATABASE_URL must remain opaque and must not be replaced globally to repurpose another app's database. All authentication, catalog, user, event, and collaboration tables live inside the allocated schema. No extension is required. Atlas revision metadata also stays in that schema.

## Secrets and plain configuration

| Name                            | Source                                                                                                 | Purpose                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| DATABASE_URL                    | Platform value in `secret/platform/{dev,prd}`; `platform` in `platform.json`                           | Opaque PostgreSQL connection                          |
| TMDB_API_READ_ACCESS_TOKEN      | `secret/apps/crvouga-organization/moviefinder/{dev,prd}`; `secrets` in `platform.json`                 | Server-only TMDB requests                             |
| MOVIEFINDER_AUTH_SECRET         | `secret/apps/crvouga-organization/moviefinder/{dev,prd}`; legacy local BETTER_AUTH_SECRET is supported | Project-specific session/auth cryptography            |
| MOVIEFINDER_OIDC_ISSUER         | Plain `env` in `platform.json`, from an approved shared relay registration                             | Environment-specific OIDC discovery                   |
| MOVIEFINDER_OIDC_CLIENT_ID      | Plain `env` in `platform.json`, from the same registration                                             | Public S256 PKCE client; no client secret             |
| MOVIEFINDER_ORIGIN              | Plain; localhost:5173 for development, `https://moviefinder.chrisvouga.dev` in `platform.json`         | Better Auth origin/callback/CSRF                      |
| MOVIEFINDER_ADDITIONAL_ORIGINS  | Plain comma-separated exact HTTPS origins; `https://www.moviefinder.app` in `platform.json`            | Independent auth/callback/CSRF per configured host    |
| MOVIEFINDER_DATABASE_ALLOCATION | Plain `env` in `platform.json`: `moviefinder`                                                          | Migration guard; not a substitute for actual approval |
| PORT                            | Plain, 8080                                                                                            | Single public Bun port                                |

Reuse platform values where appropriate; do not copy another app's OAuth credentials or authentication URL. This repository owns its Vault documents `secret/apps/crvouga-organization/moviefinder/dev` and `.../prd`. Write a value with an operator Vault login, for example `vault kv patch -mount=secret apps/crvouga-organization/moviefinder/prd NAME=-` (the value is read from standard input), keep dev and prd in parity, and declare a new runtime name under `secrets` in `platform.json`. Never print values. The deployment injects declared secrets into Railway through OpenTofu; the service does not fetch Vault at boot. Local scripts use the supported vault run wrapper, which merges `secret/platform/dev` under this repository's development values.

Google sign-in uses the shared relay's application registration API/UI, separately from infrastructure provisioning. [The setup guide](auth-relay.md) specifies the exact callback and public runtime settings. Registration credentials stay in tooling, outside the application process. Public OIDC settings belong in the service's plain `env` in `platform.json` after registration; this repository does not modify the relay's control plane.

## Image and fleet contract

- Service: `moviefinder` in `platform.json`; do not silently repurpose a legacy service.
- Source: https://github.com/crvouga-organization/moviefinder, default branch main.
- Origins: `https://moviefinder.chrisvouga.dev`, plus the alias `https://www.moviefinder.app` (zone `moviefinder.app`).
- Image: `ghcr.io/crvouga/chrisvouga-moviefinder`, built at each deployed commit by the platform's reusable workflow.
- Dockerfile/context: `./Dockerfile`, `.`. Three build/runtime dependency stages plus pinned Bun image source; one final stateless Bun process, unprivileged user, port 8080.
- Liveness: `GET /health` → 200, independent of database, Vault, TMDB, and user authentication.
- Readiness: authenticated `GET /api/ready`; PostgreSQL unavailable → 503.
- Stateful work: PostgreSQL only; no disk, Redis, broker, R2, or Turborepo service required.
- SSE: yes; preserve streaming and disable response buffering. The server sends heartbeats and honors event cursors.
- Termination: SIGTERM cancels background work, closes live streams, drains HTTP, closes pool.
- Capacity: initially small personal deployment; bounded five-connection pool and two claimed jobs.

`.github/workflows/deploy.yml` calls `crvouga-organization/personal/.github/workflows/app.yml@main` on every push to `main` and on manual dispatch. It builds the image from `./Dockerfile`, pushes it, plans and applies this repository's own OpenTofu state, and probes `/health` on each public hostname. A plan that would delete or replace a resource fails before applying. Redeploy with `gh workflow run deploy.yml` in this repository. Deploy is a separate workflow, so it does not wait for `Check`. Do not publish images manually, use Railway builds, run railway up, or change Railway/DNS outside `platform.json`. Build without secrets. Runtime configuration is never copied into the image. The optional live smoke workflow runs only on `main`, uses GitHub OIDC with the `app-release` role and exportEnv:false, and exposes only the requested key to its single command.

## Migrations and rollout

1. Declare required secret names and configuration in `platform.json` and write the values to this repository's Vault documents. Review the change on a pull request.
2. Confirm the selected dev/prd URL belongs to the app's allocated environment without logging it. Do not run local processes against production.
3. Review deterministic Atlas SQL and the additive migration strategy. Existing legacy apps/tables are not migrated, renamed, or removed by this change.
4. Run migration validation and status. Apply only with the approved allocation confirmation through `vault run`. Atlas is the sole migration authority, including Better Auth tables. Application startup never runs DDL.
5. Merging to `main` runs Deploy, which builds the image and binds only the variables declared in `platform.json`.
6. Verify public liveness, authenticated readiness, registration/session reload, live catalog ingestion, and two-user list propagation at the approved origin.
7. Roll back by reverting the change on `main`, which redeploys the previous source. Additive database changes remain compatible; do not automatically drop user/catalog/auth tables to roll back.

The desired SQL model declares the schema for disposable Atlas normalization. Application migrations contain table changes only and assume the infrastructure-owned namespace already exists. Migration generation uses a temporary embedded database populated by committed Atlas migrations, then Atlas schema diff; it does not require a paid baseline feature and does not inspect shared data.

## Local embedded PostgreSQL

`bun run dev` starts a per-checkout PostgreSQL cluster with `embedded-postgres`, creates its local database/schema, and automatically applies the committed Atlas migrations before starting the app. The connection is generated locally and replaces any Vault DATABASE_URL in child processes. Data and generated local credentials stay in ignored `.local/`, excluded from Git and Docker contexts. PostgreSQL binds only to loopback, and Stop preserves its data for the next run. No shared schema allocation flag or Docker daemon is required for local development.

`db:migrate`, `db:status`, `db:check`, and `db:drift` default to this local database. Shared operations are explicitly named `db:migrate:shared`, `db:status:shared`, `db:check:shared`, and `db:drift:shared`. They load Vault configuration and retain the existing allocation guard. Do not pass shared URLs to the local launcher or copy shared data into local development.

The previously reported missing `moviefinder.user` error came from using an unprovisioned shared database during local startup. That path is replaced by automatic embedded setup. The allocation requirements above apply to shared deployment only.

## Production migrations

The production migration workflow is `.github/workflows/migrate.yml`. It runs only on `main`.
It checks that `platform.json` declares the `moviefinder` allocation (`scripts/verify-allocation.ts`),
uses GitHub OIDC with the `app-release` role to read only `DATABASE_URL` from `secret/platform/prd`,
validates the committed Atlas migrations and applies them inside the `moviefinder` schema.
It never runs as part of local startup, image building or a pull request.
The shared database also holds other applications' schemas, so everything this project does is
confined to `moviefinder`. Atlas apply/status receive a URL with `search_path=moviefinder`
(`src/server/db/scope.ts`); an unscoped URL makes Atlas reject the database as "not clean" and apply
nothing. Application SQL is always schema-qualified, and the integration database runs with an
empty `search_path` so any unqualified reference fails. Other schemas are never inspected or
modified.

On every push to `main`, `.github/workflows/check.yml` runs this same workflow (`migrate` job) after
all validation jobs pass. Deploy runs on the same push without waiting for it, so a new image can
start before its migration is applied: keep migrations additive, and expect `/api/ready` to report
missing schema until the migration finishes. The workflow can still be dispatched manually on `main`.
The opaque dev/prd DATABASE_URL contracts currently resolve to the same platform
foundation database; this repository does not provision separate physical databases.
Local development and automated tests remain isolated in embedded PostgreSQL.
