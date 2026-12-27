import { expect, it } from "vite-plus/test";
import manifest from "../../hosting.json";
import { readConfig } from "../../src/server/config";
import {
  approvedRegistration,
  approvedTarget,
  verifyRuntimeConfig,
} from "../../scripts/production";
import { verifyAllocation } from "../../scripts/verify-allocation";

const service = manifest.services.moviefinder;
const revision = "a".repeat(40);
const database = {
  GITHUB_REF: "refs/heads/main",
  GITHUB_EVENT_NAME: "workflow_dispatch",
  GITHUB_SHA: revision,
  MOVIEFINDER_APPROVED_REVISION: revision,
  MOVIEFINDER_VERIFIED_DATABASE: "moviefinder.branch@database.psdb.cloud/movies",
  DATABASE_URL:
    "postgres://moviefinder.branch:test-only@database.psdb.cloud/movies?sslmode=verify-full",
};
const registration = {
  issuer: "https://login.example.org/realms/movies",
  clientId: "movies",
  callbacks: [
    "https://moviefinder.chrisvouga.dev/api/auth/callback/auth-relay",
    "https://www.moviefinder.app/api/auth/callback/auth-relay",
  ],
  expiresAt: new Date(Date.now() + 3600000).toISOString(),
};
const production = {
  ...database,
  MOVIEFINDER_AUTH_SECRET: "test-only-session-secret-minimum-length",
  TMDB_API_READ_ACCESS_TOKEN: "test-only",
};

it("requires the exact hosting allocation, both domains and explicit secrets", () => {
  expect(() => verifyAllocation(manifest)).not.toThrow();
  for (const change of [
    { env: { ...service.env, MOVIEFINDER_DATABASE_ALLOCATION: "public" } },
    { env: { ...service.env, DATABASE_URL: "injected" } },
    { env: { ...service.env, MOVIEFINDER_SIGNED_OUT_ONLY: undefined } },
    { env: { ...service.env, MOVIEFINDER_OIDC_ISSUER: registration.issuer } },
    { secrets: [...service.secrets, "MOVIEFINDER_OIDC_CLIENT_ID"] },
    { aliases: [] },
    { hostname: "example.org" },
    { env: { ...service.env, MOVIEFINDER_ADDITIONAL_ORIGINS: "https://example.org" } },
    { env: { ...service.env, PORT: "8081" } },
    { platform: ["DATABASE_URL"] },
    { secrets: service.secrets.filter((name) => name !== "DATABASE_URL") },
  ]) {
    expect(() =>
      verifyAllocation({ services: { moviefinder: { ...service, ...change } } }),
    ).toThrow();
  }
});

it("binds production to a manually approved main revision and verified database role and route", () => {
  expect(approvedTarget(database)).toEqual({ database: "movies", role: "moviefinder" });
  for (const change of [
    { GITHUB_REF: "refs/heads/other" },
    { GITHUB_EVENT_NAME: "push" },
    { MOVIEFINDER_APPROVED_REVISION: "b".repeat(40) },
    { MOVIEFINDER_VERIFIED_DATABASE: "" },
    { DATABASE_URL: database.DATABASE_URL.replace(".branch", ".other") },
    { DATABASE_URL: database.DATABASE_URL.replace("verify-full", "disable") },
    { DATABASE_URL: database.DATABASE_URL + "&host=other" },
    { DATABASE_URL: database.DATABASE_URL.replace("/movies", "/other") },
    { DATABASE_URL: database.DATABASE_URL.replace(":test-only", "") },
    { DATABASE_URL: database.DATABASE_URL.replace("database.", "other.") },
  ])
    expect(() => approvedTarget({ ...database, ...change })).toThrow();
});

it("keeps the runtime signed out and rejects stale registrations and missing secrets", () => {
  expect(verifyRuntimeConfig(production)).toBeUndefined();
  for (const name of service.secrets)
    expect(() => verifyRuntimeConfig({ ...production, [name]: "" })).toThrow();
  for (const change of [
    {
      MOVIEFINDER_OIDC_ISSUER: registration.issuer,
      MOVIEFINDER_OIDC_CLIENT_ID: registration.clientId,
    },
    { MOVIEFINDER_VERIFIED_OIDC: JSON.stringify(registration) },
  ])
    expect(() => verifyRuntimeConfig({ ...production, ...change })).toThrow();
});

it("keeps exact callback and expiry checks for a future independent registration", () => {
  const config = readConfig({
    ...production,
    ...service.env,
    MOVIEFINDER_SIGNED_OUT_ONLY: undefined,
    MOVIEFINDER_OIDC_ISSUER: registration.issuer,
    MOVIEFINDER_OIDC_CLIENT_ID: registration.clientId,
  });
  expect(approvedRegistration(config, JSON.stringify(registration))).toBe(registration.issuer);
  expect(() => approvedRegistration(config)).toThrow();
  for (const change of [
    { issuer: "https://other.example.org" },
    { clientId: "different" },
    { callbacks: registration.callbacks.slice(0, 1) },
    { callbacks: [...registration.callbacks, "https://other.example.org"] },
    { expiresAt: "2020-01-01T00:00:00Z" },
  ])
    expect(() =>
      approvedRegistration(config, JSON.stringify({ ...registration, ...change })),
    ).toThrow();
});
