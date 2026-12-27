import { z } from "zod";
import { DATABASE_SCHEMA } from "../src/server/db/scope";

const requiredSecrets = ["DATABASE_URL", "MOVIEFINDER_AUTH_SECRET", "TMDB_API_READ_ACCESS_TOKEN"];

const approved = z.object({
  services: z.strictObject({
    moviefinder: z.object({
      build: z.object({ dockerfile: z.literal("./Dockerfile"), context: z.literal(".") }),
      port: z.literal(8080),
      health_path: z.literal("/health"),
      hostname: z.literal("moviefinder.chrisvouga.dev"),
      aliases: z.tuple([
        z.object({
          hostname: z.literal("www.moviefinder.app"),
          zone: z.literal("moviefinder.app"),
          proxied: z.literal(true),
        }),
      ]),
      env: z
        .object({
          NODE_ENV: z.literal("production"),
          MOVIEFINDER_SIGNED_OUT_ONLY: z.literal("true"),
          MOVIEFINDER_OIDC_ISSUER: z.never().optional(),
          MOVIEFINDER_OIDC_CLIENT_ID: z.never().optional(),
          MOVIEFINDER_DATABASE_ALLOCATION: z.literal(DATABASE_SCHEMA),
          MOVIEFINDER_ORIGIN: z.literal("https://moviefinder.chrisvouga.dev"),
          MOVIEFINDER_ADDITIONAL_ORIGINS: z.literal("https://www.moviefinder.app"),
        })
        .catchall(z.string())
        .refine((env) => requiredSecrets.every((name) => !(name in env))),
      secrets: z
        .array(z.string())
        .refine(
          (names) =>
            names.length === requiredSecrets.length &&
            requiredSecrets.every((name) => names.includes(name)),
        ),
      platform: z.never().optional(),
      observability: z.literal(false),
    }),
  }),
});

export function verifyAllocation(document: unknown) {
  if (!approved.safeParse(document).success)
    throw new Error(
      "Production blocked: hosting.json does not match the approved MovieFinder allocation.",
    );
}

// The approved target is recorded separately after a verified restore. Disallow
// query overrides (including alternate hosts) and bind the branch-routing role.
export function verifyTarget(connection: string, target: string | undefined) {
  const url = new URL(connection);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !/^moviefinder(\.[a-zA-Z0-9_-]+)?$/.test(url.username) ||
    !url.password ||
    !/^[a-z0-9.-]+\.psdb\.cloud$/.test(url.hostname) ||
    !/^\/[a-zA-Z0-9_-]+$/.test(url.pathname) ||
    url.search !== "?sslmode=verify-full" ||
    url.hash ||
    target !== `${url.username}@${url.host}${url.pathname}`
  )
    throw new Error("Unverified production database target.");
  return { database: url.pathname.slice(1), role: url.username.split(".")[0]! };
}
