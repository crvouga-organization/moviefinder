# Google sign-in

The original site must stay offline. The retained manifest sets `MOVIEFINDER_SIGNED_OUT_ONLY=true`. In this mode the application allows public reads on both configured origins. Sign-in, callback handling and account interactions are unavailable. Session lookups return no user, even with a valid saved cookie. Existing users, account links, sessions and posts remain stored. This mode rejects configured identity providers. Never use the public service as proof that sign-in works.

## Enabling sign-in

Before enabling production sign-in in a separate reviewed change, complete the registration and account transfer below. Any future change must restore both OIDC inputs to the manifest, runtime and allocation validation, verify registration evidence, remove the signed-out setting, and require a positive sign-in probe on both hosts. Require fresh session credentials and invalidate old sessions before enabling authentication.

When enabled, MovieFinder uses its own Google-backed OIDC issuer and a public authorization-code client with S256 PKCE. The operator supplies the exact `MOVIEFINDER_OIDC_ISSUER` and `MOVIEFINDER_OIDC_CLIENT_ID`. MovieFinder never receives Google credentials, a client secret or registration authority. Password registration, password sign-in and recovery stay disabled.

## Production registration

Register a dedicated production client with only these exact redirect URIs. The fixed `auth-relay` suffix is the persisted Better Auth provider identifier.

- `https://moviefinder.chrisvouga.dev/api/auth/callback/auth-relay`
- `https://www.moviefinder.app/api/auth/callback/auth-relay`

The first host is primary. The second is an explicit additional origin. The apex redirect is outside the authentication boundary. Never register wildcards. Each host has its own host-only Secure cookies and CSRF boundary. The application chooses configured origins by host and ignores forwarded host overrides.

Use a canonical HTTPS issuer on an independent domain, with no credentials, query, fragment or trailing slash. Discovery must return the identical issuer with same-origin authorization, token and JWKS endpoints and support code, S256 and RS256. Use the Google identity provider, scopes `openid email profile`, a public token exchange and verified email claims. Register a separate issuer and client for development.

Read back the active client and verify live Google sign-in, session reload, sign-out, protected deep links, independent sessions on both hosts, simultaneous tabs and rejected unregistered redirects. Only then record the production environment variable `MOVIEFINDER_VERIFIED_OIDC` as JSON with fields `issuer`, `clientId`, `callbacks` (the two exact strings above), and `expiresAt` (UTC ISO time no later than registration expiry). This is operator evidence. Automated discovery cannot demonstrate that Google consent works or the provider accepts both redirects. Remove the approval when configuration changes.

## Identity transfer

Existing provider accounts are keyed by the exact pair `[issuer, subject]`. A new issuer changes that key even if the Google account is unchanged. Before releasing, obtain an operator-verified one-to-one mapping using stable provider identity, resolve collisions and reconcile the restored account records through a separately reviewed data migration. Preserve user IDs, posts, follows and account ownership. Revoke old sessions and pending transactions and handle encrypted provider tokens before rotating the session secret. Never infer equivalence from email or substitute an issuer string without verifying the subject. The account verification helper rejects remaining accounts from a different issuer. It cannot prove subject ownership.

## Local setup

Signed-out development needs no registration. To enable Google, register exactly `http://localhost:<port>/api/auth/callback/auth-relay` on a fixed available port. Supply `MOVIEFINDER_WEB_PORT` and both public OIDC settings in the environment, or save a public registration record under ignored `.local/oidc.json` with `issuer`, `clientId`, `callbackURL` and ISO `expiresAt`. Explicit settings take precedence. Expired records, mismatched ports, incomplete settings and nonlocal saved callbacks fail startup. Use separate clients and ports for concurrent checkouts.

## Validation

Each login uses random state, nonce and an S256 verifier, a distinct signed HttpOnly SameSite=Lax cookie and an atomic single-use database transaction bound to issuer, client and exact origin. The app never retries a code exchange. Discovery and JWKS caches are bounded. Redirects from provider endpoints are refused. JOSE verifies RS256, issuer, audience, authorized party, expiry, issue time, nonce, stable subject and verified email. Existing sessions can survive provider outages. New authentication fails closed. A verified Google login may claim a password-only account under the existing account policy, never another Google identity.

`bun run test:integration` and `bun run test:e2e` exercise the real callbacks against local fixtures. HTTP loopback issuers work only in test mode. Fixture success is separate from production acceptance. Never retain callback query strings, tokens, personal data or cookies as evidence.
