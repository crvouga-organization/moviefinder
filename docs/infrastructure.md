# Hosting and data preservation

**The original MovieFinder must stay offline.** Do not publish images, start a public service, change DNS, or move traffic. Keep both domain registrations, the database, all accounts and stored data, and all recovery material intact. Never reuse resources from another MovieFinder project.

## Hosting validation

[hosting.json](../hosting.json) records the application contract for one stateless Bun service. It retains the original origins, port, health path, runtime settings and secret names. The two hostnames identify the original application and its exact callbacks. The signed-out setting disables sign-in and session lookup in the app. It does not take a site offline.

[The hosting workflow](../.github/workflows/hosting.yml) calls [the shared workflow](https://github.com/crvouga-organization/personal/blob/main/.github/workflows/hosting.yml) with `validate_only: true` on pull requests and manual dispatch. Both triggers use read-only contents access and pass no secrets. [The editor schema](../hosting.schema.json) forwards to the shared schema. The personal repository owns provider configuration and deployment code. MovieFinder has no deployment workflow.

## Recovery safeguards

Preserve encrypted state, separate passphrases, credentials, project configuration, DNS records, identity mappings and consistent backups of the `moviefinder` schema, including Atlas revisions and sequence positions. Keep protected backup locations and verification evidence outside Git, logs and build artifacts. Removing infrastructure definitions from source does not authorize deleting resources or recovery material.

Any recovery requires separate approval. Test the restore in isolation. Compare grants, row counts, keys, sequence positions, Atlas history, application invariants and account mappings. Never run independent writers against divergent copies. Preserve user IDs and provider account links without rewriting them. Follow [identity transfer](oidc.md#identity-transfer) before any change of issuer. Never infer identity from email. On failure, stop and preserve the source, target and backups. Never automatically roll back data changes or transfer DNS.

## Manual application operations

Hosting validation cannot run either operation below. Both require an explicit manual dispatch on main. Restrict the `production` environment to reviewed main revisions and require operator approval.

- **Migrate production database** reruns [Check](../.github/workflows/check.yml) and validates the committed Atlas migrations. Use only after independent approval and verification of the restored target. The [migration script](../scripts/production.ts) checks the revision, application allocation, database route, role, schema ownership and existing Atlas revision table before applying migrations scoped to `moviefinder`. It then checks Atlas status and table readiness. Keep migrations additive. No server or image build runs migrations.
- **Live catalog smoke** reads the external catalog with only the project's `TMDB_API_READ_ACCESS_TOKEN`.

The migration requires three protected inputs. Keep the secret value and raw database evidence out of logs and artifacts.

- `MOVIEFINDER_APPROVED_REVISION` is the full main commit SHA approved for the operation.
- `MOVIEFINDER_VERIFIED_DATABASE` is the independently checked `username@host[:port]/database` of the restored branch, including any routing suffix and no password.
- `DATABASE_URL` is the dedicated PostgreSQL URI for the verified MovieFinder role and host, with a password, explicit database and exactly `?sslmode=verify-full`.

## Local isolation

`bun run dev` and the default database commands use loopback-only embedded PostgreSQL in ignored `.local/` regardless of inherited `DATABASE_URL`. Tests use disposable embedded databases or a validated loopback `TEST_DATABASE_URL` ending in `_test`. `bun run db:verify` replays committed Atlas migrations and compares the desired SQL schema on an isolated cluster. No production connection or infrastructure checkout is needed.
