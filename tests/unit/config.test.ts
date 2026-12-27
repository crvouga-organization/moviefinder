import { expect, it } from "vite-plus/test";

import { applicationOrigins, readConfig } from "../../src/server/config";
import { authCookiePrefix } from "../../src/server/auth-relay";
const authEnv = {
  DATABASE_URL: "test",
  BETTER_AUTH_SECRET: "test-only-auth-secret-at-least-32-characters",
};
it("accepts only explicit additional origins and preserves the primary origin", () => {
  const env = { ...authEnv, MOVIEFINDER_ORIGIN: "https://moviefinder.chrisvouga.dev" };
  const config = readConfig({
    ...env,
    MOVIEFINDER_ADDITIONAL_ORIGINS: "https://www.moviefinder.app",
  });
  expect(applicationOrigins(config)).toEqual([
    env.MOVIEFINDER_ORIGIN,
    "https://www.moviefinder.app",
  ]);
  for (const value of [
    "https://*.moviefinder.app",
    "https://www.moviefinder.app/",
    "https://www.moviefinder.app/callback",
    "http://www.moviefinder.app",
    "https://user@www.moviefinder.app",
    env.MOVIEFINDER_ORIGIN,
  ])
    expect(() => readConfig({ ...env, MOVIEFINDER_ADDITIONAL_ORIGINS: value })).toThrow();
});
it("requires explicit signed-out hosting or an independent production provider", () => {
  const production = {
    ...authEnv,
    MOVIEFINDER_AUTH_SECRET: authEnv.BETTER_AUTH_SECRET,
    NODE_ENV: "production",
    MOVIEFINDER_ORIGIN: "https://moviefinder.chrisvouga.dev",
  };
  expect(() => readConfig(production)).toThrow("are required in production");
  const offline = { ...production, MOVIEFINDER_SIGNED_OUT_ONLY: "true" };
  expect(readConfig(offline).MOVIEFINDER_OIDC_ISSUER).toBeUndefined();
  expect(() => readConfig({ ...offline, MOVIEFINDER_SIGNED_OUT_ONLY: "false" })).toThrow();
  expect(() =>
    readConfig({
      ...offline,
      MOVIEFINDER_OIDC_ISSUER: "https://id.example.org",
      MOVIEFINDER_OIDC_CLIENT_ID: "test",
    }),
  ).toThrow("Signed-out hosting");
  expect(
    readConfig({
      ...production,
      MOVIEFINDER_OIDC_ISSUER: "https://login.example.org/realms/moviefinder",
      MOVIEFINDER_OIDC_CLIENT_ID: "app-production-test",
    }).MOVIEFINDER_OIDC_CLIENT_ID,
  ).toBe("app-production-test");
});
it("requires an explicit independent OIDC registration and rejects ambiguous issuers", () => {
  const registration = {
    MOVIEFINDER_OIDC_CLIENT_ID: "movie-finder",
    MOVIEFINDER_OIDC_ISSUER: "https://login.example.org",
  };
  expect(() => readConfig({ ...authEnv, MOVIEFINDER_OIDC_CLIENT_ID: "app-test" })).toThrow(
    "must be set together",
  );
  expect(() =>
    readConfig({ ...authEnv, MOVIEFINDER_OIDC_ISSUER: registration.MOVIEFINDER_OIDC_ISSUER }),
  ).toThrow("must be set together");
  expect(() =>
    readConfig({
      ...authEnv,
      ...registration,
      NODE_ENV: "production",
      MOVIEFINDER_ORIGIN: "https://movies.example.org",
    }),
  ).toThrow("Invalid configuration");
  expect(() =>
    readConfig({ ...authEnv, ...registration, MOVIEFINDER_OIDC_CLIENT_ID: " client " }),
  ).toThrow("Invalid configuration");
  for (const issuer of [
    "http://login.example.org",
    "http://127.0.0.1:5555",
    "https://login.chrisvouga.dev/realm",
    "https://*.test",
    "https://localhost",
    "https://example.org/",
    "https://me@example.org",
    "https://example.org/a/../b",
    "https://example.org/x?",
    "https://example.org/x#id",
    " https://example.org",
    "https://example.org./realm",
  ]) {
    expect(() =>
      readConfig({ ...authEnv, ...registration, MOVIEFINDER_OIDC_ISSUER: issuer }),
    ).toThrow("exact HTTPS issuer");
  }
});
it("namespaces cookies by application and exact instance origin", () => {
  const a = readConfig({ ...authEnv, MOVIEFINDER_ORIGIN: "http://localhost:5173" });
  const b = readConfig({ ...authEnv, MOVIEFINDER_ORIGIN: "http://localhost:8080" });
  expect(authCookiePrefix(a)).toMatch(/^moviefinder-/);
  expect(authCookiePrefix(a)).not.toBe(authCookiePrefix(b));
  expect(authCookiePrefix(a)).toBe(authCookiePrefix({ ...a }));
});
it("uses the project-owned auth secret while preserving existing local configuration", () => {
  const legacy = "local-development-only-secret-long-enough";
  const project = "project-owned-production-secret-long-enough";
  expect(readConfig({ DATABASE_URL: "test", BETTER_AUTH_SECRET: legacy }).BETTER_AUTH_SECRET).toBe(
    legacy,
  );
  expect(
    readConfig({
      DATABASE_URL: "test",
      BETTER_AUTH_SECRET: legacy,
      MOVIEFINDER_AUTH_SECRET: project,
    }).BETTER_AUTH_SECRET,
  ).toBe(project);
  expect(() =>
    readConfig({
      DATABASE_URL: "test",
      BETTER_AUTH_SECRET: legacy,
      MOVIEFINDER_AUTH_SECRET: "invalid",
    }),
  ).toThrow("Invalid configuration");
});
