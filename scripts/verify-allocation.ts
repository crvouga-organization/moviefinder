// Approval is the moviefinder allocation declared in this repository's reviewed platform.json on
// the default branch, not possession of DATABASE_URL.
export function verifyAllocation(document: unknown) {
  const manifest = document as {
    services?: Record<
      string,
      { env?: Record<string, string>; platform?: string[] | Record<string, string> }
    >;
  };
  const service = manifest.services?.moviefinder;
  const platform = service?.platform;
  const receivesDatabase = Array.isArray(platform)
    ? platform.includes("DATABASE_URL")
    : platform?.DATABASE_URL === "DATABASE_URL";
  if (service?.env?.MOVIEFINDER_DATABASE_ALLOCATION !== "moviefinder" || !receivesDatabase)
    throw new Error(
      "Production migration blocked: platform.json has not approved this repository’s moviefinder allocation.",
    );
}
if (import.meta.main) {
  verifyAllocation(await Bun.file(new URL("../platform.json", import.meta.url)).json());
  process.stdout.write("Verified the declared MovieFinder schema allocation.\n");
}
