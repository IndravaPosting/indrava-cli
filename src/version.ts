// kept in step with package.json by version.test.ts (the bundle has no package.json to read)
export const VERSION = "0.10.12";

/** Whether `latest` is a higher x.y.z than `current`. */
export const newer = (latest: string, current: string): boolean => {
  const [a, b] = [latest, current].map((v) => v.split(".").map((n) => Number.parseInt(n, 10)));
  for (let i = 0; i < 3; i++)
    if ((a?.[i] ?? 0) !== (b?.[i] ?? 0)) return (a?.[i] ?? 0) > (b?.[i] ?? 0);
  return false;
};

/**
 * The newest published version, asked of the npm registry at most once a day (`cache` holds
 * the answer); undefined on any failure, so `--version` never waits more than 1.5 s or errs. INDRAVA_NO_UPDATE_CHECK=1 turns it off.
 */
export async function latestVersion(cache: {
  read: () => { at: number; version: string } | undefined;
  write: (v: { at: number; version: string }) => void;
}): Promise<string | undefined> {
  if (process.env.INDRAVA_NO_UPDATE_CHECK) return undefined;
  const hit = cache.read();
  if (hit && Date.now() - hit.at < 86_400_000) return hit.version;
  try {
    const res = await fetch("https://registry.npmjs.org/@indrava/cli/latest", {
      signal: AbortSignal.timeout(1500),
    });
    const { version } = (await res.json()) as { version?: string };
    if (!res.ok || typeof version !== "string") return undefined;
    cache.write({ at: Date.now(), version });
    return version;
  } catch {
    return undefined;
  }
}
