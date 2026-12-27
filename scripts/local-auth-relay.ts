import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { oidcClientId, validIssuer } from "../src/server/config";

export async function localDevAuth(env: NodeJS.ProcessEnv, directory = process.cwd()) {
  const issuer = env.MOVIEFINDER_OIDC_ISSUER;
  const clientId = env.MOVIEFINDER_OIDC_CLIENT_ID;
  if (!!issuer !== !!clientId)
    throw new Error("MOVIEFINDER_OIDC_ISSUER and MOVIEFINDER_OIDC_CLIENT_ID must be set together");
  if (issuer && clientId) {
    if (!validIssuer(issuer) || !oidcClientId.safeParse(clientId).success)
      throw new Error("Invalid local OIDC settings");
    if (!env.MOVIEFINDER_WEB_PORT)
      throw new Error(
        "Explicit Google OIDC settings require MOVIEFINDER_WEB_PORT to match the registered callback",
      );
    return { issuer, clientId, port: Number(env.MOVIEFINDER_WEB_PORT) };
  }
  const relay = await readLocalAuthRelay(directory);
  if (relay && env.MOVIEFINDER_WEB_PORT && Number(env.MOVIEFINDER_WEB_PORT) !== relay.port)
    throw new Error(
      "MOVIEFINDER_WEB_PORT differs from the registered Google callback; update the OIDC registration first",
    );
  return relay;
}

// Public connection settings returned by the identity provider. No credentials belong here.
const settingsSchema = z.object({
  issuer: z.string().refine((value) => validIssuer(value)),
  clientId: oidcClientId,
  callbackURL: z.string().refine((value) => URL.canParse(value)),
  expiresAt: z.iso.datetime(),
});

export async function readLocalAuthRelay(directory = process.cwd()) {
  let source: string;
  try {
    source = await readFile(join(directory, ".local/oidc.json"), "utf8");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT")
      return undefined;
    throw new Error("Cannot read local OIDC settings");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error("Invalid local OIDC settings");
  }
  const result = settingsSchema.safeParse(parsed);
  if (!result.success) throw new Error("Invalid local OIDC settings");
  const settings = result.data;
  const callback = new URL(settings.callbackURL);
  if (
    settings.callbackURL !== `http://localhost:${callback.port}/api/auth/callback/auth-relay` ||
    !callback.port ||
    Number(callback.port) < 1
  )
    throw new Error("Local OIDC settings require an exact localhost callback");
  if (Date.parse(settings.expiresAt) <= Date.now())
    throw new Error(
      "MovieFinder's local Google registration expired; renew it through the identity provider",
    );
  return { ...settings, port: Number(callback.port), origin: callback.origin };
}
