import { sql } from "drizzle-orm";
import { z } from "zod";
import manifest from "../hosting.json";
import { applicationOrigins, readConfig } from "../src/server/config";
import { discoverOidc, relayCallbackPath, relayProviderId } from "../src/server/auth-relay";
import { createDatabase, type Database } from "../src/server/db";
import { assertDatabaseReady } from "../src/server/db/readiness";
import { schemaScopedUrl } from "../src/server/db/scope";
import { verifyAllocation, verifyTarget } from "./verify-allocation";

type Environment = Record<string, string | undefined>;

export function approvedTarget(env: Environment) {
  verifyAllocation(manifest);
  if (
    env.GITHUB_REF !== "refs/heads/main" ||
    env.GITHUB_EVENT_NAME !== "workflow_dispatch" ||
    !env.GITHUB_SHA ||
    !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA) ||
    env.GITHUB_SHA !== env.MOVIEFINDER_APPROVED_REVISION ||
    !env.DATABASE_URL
  )
    throw new Error("Unapproved revision or missing production database.");
  return verifyTarget(env.DATABASE_URL, env.MOVIEFINDER_VERIFIED_DATABASE);
}

export function approvedRelease(env: Environment) {
  const service = manifest.services.moviefinder;
  if (!service.secrets.every((name) => env[name]?.trim()))
    throw new Error("Missing MovieFinder production secrets.");
  const config = readConfig({ ...env, ...service.env });
  if (config.MOVIEFINDER_SIGNED_OUT_ONLY) {
    if (env.MOVIEFINDER_VERIFIED_OIDC) throw new Error("Unexpected sign-in approval.");
    return undefined;
  }
  return approvedRegistration(config, env.MOVIEFINDER_VERIFIED_OIDC);
}

export function approvedRegistration(config: ReturnType<typeof readConfig>, evidence?: string) {
  const verified = z
    .object({
      issuer: z.string(),
      clientId: z.string(),
      callbacks: z.array(z.string()),
      expiresAt: z.iso.datetime(),
    })
    .parse(JSON.parse(evidence ?? "null"));
  const callbacks = applicationOrigins(config).map((origin) => origin + relayCallbackPath);
  if (
    verified.issuer !== config.MOVIEFINDER_OIDC_ISSUER ||
    verified.clientId !== config.MOVIEFINDER_OIDC_CLIENT_ID ||
    !(Date.parse(verified.expiresAt) > Date.now()) ||
    verified.callbacks.length !== callbacks.length ||
    !callbacks.every((callback) => verified.callbacks.includes(callback))
  )
    throw new Error("Unverified or expired production registration.");
  return config.MOVIEFINDER_OIDC_ISSUER!;
}

async function atlas(action: "apply" | "status", connection: string) {
  const child = Bun.spawn(
    [
      "atlas",
      "migrate",
      action,
      "--env",
      "app",
      ...(action === "status" ? ["--format", "{{ .Status }}"] : []),
    ],
    {
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        ATLAS_NO_UPDATE_NOTIFIER: "1",
        DATABASE_URL: schemaScopedUrl(connection),
      },
      stdout: action === "status" ? "pipe" : "ignore",
      stderr: "ignore",
    },
  );
  const watchdog = setTimeout(() => child.kill("SIGKILL"), 5 * 60_000);
  try {
    if (
      (await child.exited) !== 0 ||
      (action === "status" && (await new Response(child.stdout).text()).trim() !== "OK")
    )
      throw new Error("Atlas failed or migrations are pending.");
  } finally {
    clearTimeout(watchdog);
  }
}

// Changing issuer changes the account key. Block release until existing Google
// accounts have been reconciled by verified subject, never by matching email.
export async function verifyAccounts(db: Database, issuer: string) {
  const stale = await db.execute(sql`
    select 1 from moviefinder.account where provider_id = ${relayProviderId}
      and (jsonb_array_length(account_id::jsonb) <> 2 or
           account_id::jsonb ->> 0 is distinct from ${issuer} or
           jsonb_typeof(account_id::jsonb -> 1) is distinct from 'string' or
           nullif(trim(account_id::jsonb ->> 1), '') is null)
    limit 1`);
  if (stale.rows.length) throw new Error("Account migration is incomplete.");
}

export async function verifySchema(db: Database, target: ReturnType<typeof verifyTarget>) {
  const verified = await db.execute(sql`
      select 1 from pg_namespace
      where nspname = 'moviefinder' and pg_get_userbyid(nspowner) = current_user
      and current_user = ${target.role} and current_database() = ${target.database}
      and to_regclass('moviefinder.atlas_schema_revisions') is not null
    `);
  if (verified.rows.length !== 1) throw new Error("Production schema verification failed.");
}

async function production(mode: string | undefined) {
  if (mode !== "migrate" && mode !== "deploy") throw new Error("Expected migrate or deploy.");
  const target = approvedTarget(process.env);
  const issuer = mode === "deploy" ? approvedRelease(process.env) : undefined;
  if (issuer) await discoverOidc(issuer);
  const connection = process.env.DATABASE_URL!;
  const { db, pool } = createDatabase(connection);
  try {
    await verifySchema(db, target);
    if (mode === "migrate") await atlas("apply", connection);
    await atlas("status", connection);
    await assertDatabaseReady(db);
    if (issuer) await verifyAccounts(db, issuer);
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  try {
    await production(process.argv[2]);
    console.log("Production checks passed.");
  } catch {
    // Provider, URL, driver and Atlas errors may contain production input.
    console.error(
      "Production operation blocked. Verify revision, database restore, Atlas status and authentication settings. See docs/infrastructure.md.",
    );
    process.exitCode = 1;
  }
}
