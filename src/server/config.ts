import { z } from "zod";
export const oidcClientId = z.string().regex(/^[!-~]+$/);

export function validIssuer(issuer: string, test = false) {
  if (!URL.canParse(issuer)) return false;
  const url = new URL(issuer);
  const local =
    test && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  // Never accept the former provider zone, including via a stale local registration.
  const independent =
    url.protocol === "https:" &&
    z.hostname().safeParse(url.hostname).success &&
    url.hostname.includes(".") &&
    !url.hostname.endsWith(".") &&
    !z.ipv4().safeParse(url.hostname).success &&
    !/(^|\.)chrisvouga\.dev$/i.test(url.hostname);
  return (
    (independent || local) &&
    !url.username &&
    !url.password &&
    !issuer.endsWith("/") &&
    !issuer.includes("?") &&
    !issuer.includes("#") &&
    issuer === url.origin + (url.pathname === "/" ? "" : url.pathname)
  );
}

export const configSchema = z.object({
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32),
  MOVIEFINDER_ORIGIN: z.url().default("http://localhost:5173"),
  MOVIEFINDER_ADDITIONAL_ORIGINS: z.string().optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MOVIEFINDER_TELEMETRY_DIR: z.string().optional(),
  TMDB_API_READ_ACCESS_TOKEN: z.string().optional(),
  MOVIEFINDER_SIGNED_OUT_ONLY: z.literal("true").optional(),
  MOVIEFINDER_OIDC_ISSUER: z.string().min(1).optional(),
  MOVIEFINDER_OIDC_CLIENT_ID: oidcClientId.optional(),
});
export type Config = z.infer<typeof configSchema>;
export function readConfig(env: Record<string, string | undefined>) {
  const result = configSchema.safeParse({
    ...env,
    BETTER_AUTH_SECRET:
      env.NODE_ENV === "production"
        ? env.MOVIEFINDER_AUTH_SECRET
        : (env.MOVIEFINDER_AUTH_SECRET ?? env.BETTER_AUTH_SECRET),
  });
  if (!result.success)
    throw new Error(
      `Invalid configuration: ${result.error.issues.map((i) => i.path.join(".")).join(", ")}`,
    );
  if (result.data.NODE_ENV === "production" && !env.MOVIEFINDER_ORIGIN)
    throw new Error("MOVIEFINDER_ORIGIN is required in production");
  if (result.data.NODE_ENV === "production" && result.data.MOVIEFINDER_TELEMETRY_DIR)
    throw new Error("MOVIEFINDER_TELEMETRY_DIR is for local development only");
  const origins = applicationOrigins(result.data);
  for (const origin of origins) {
    const url = new URL(origin);
    const loopback =
      result.data.NODE_ENV !== "production" &&
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname);
    if (
      url.origin !== origin ||
      url.username ||
      url.password ||
      (!loopback && url.protocol !== "https:") ||
      url.hostname.includes("*")
    )
      throw new Error(
        "Application origins must be exact HTTPS origins (HTTP loopback for local tests/development)",
      );
  }
  if (new Set(origins.map((origin) => new URL(origin).host)).size !== origins.length)
    throw new Error("Application origins must have distinct hosts");
  const { MOVIEFINDER_OIDC_ISSUER: issuer, MOVIEFINDER_OIDC_CLIENT_ID: clientId } = result.data;
  if (!!issuer !== !!clientId)
    throw new Error("MOVIEFINDER_OIDC_ISSUER and MOVIEFINDER_OIDC_CLIENT_ID must be set together");
  if (result.data.MOVIEFINDER_SIGNED_OUT_ONLY && issuer)
    throw new Error("Signed-out hosting cannot configure a sign-in provider");
  if (result.data.NODE_ENV === "production" && !issuer && !result.data.MOVIEFINDER_SIGNED_OUT_ONLY)
    throw new Error(
      "MOVIEFINDER_OIDC_ISSUER and MOVIEFINDER_OIDC_CLIENT_ID are required in production",
    );
  if (issuer && !validIssuer(issuer, result.data.NODE_ENV === "test"))
    throw new Error(
      "MOVIEFINDER_OIDC_ISSUER must be an exact HTTPS issuer on an independent host without a trailing slash",
    );
  return result.data;
}

export function applicationOrigins(config: Config): string[] {
  return [
    config.MOVIEFINDER_ORIGIN,
    ...(config.MOVIEFINDER_ADDITIONAL_ORIGINS ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  ];
}
