import { UsageError } from "#/args.ts";
import type { SetupLinks } from "#/args-types.ts";
import { previewTable } from "#/channels-connect.ts";
import { type Channel, type Resolved, resolveChannels } from "#/prepare.ts";
import { resolvedLines } from "#/prepared.ts";
import { dryRun } from "#/request-helpers.ts";
import { api, load } from "#/session.ts";
import { VERSION } from "#/version.ts";

/** Where the API address came from, for doctor. */
export const apiSource = (flag?: string) =>
  flag
    ? "--api-url"
    : process.env.INDRAVA_API_URL
      ? "$INDRAVA_API_URL"
      : load()?.apiUrl
        ? "login"
        : "default";

export async function doctor(apiUrl: string, flag?: string) {
  const env = process.env.INDRAVA_API_URL;
  const hints: string[] = [];
  // notes are printed but, unlike hints, do not fail the check
  const notes: string[] = [];
  if (!flag && env && /\/api\/v1\/*$/.test(env))
    notes.push(`INDRAVA_API_URL ends in /api/v1: fine, the CLI drops it (${apiUrl} is enough)`);
  if (!flag && env && !/^https?:\/\//.test(env))
    hints.push("INDRAVA_API_URL is not an http(s) address");
  const health = await fetch(`${apiUrl}/health`).then(
    (r) => r.ok,
    () => false,
  );
  if (!health) hints.push(`${apiUrl}/health does not answer: is the API address right?`);
  const spec = (await fetch(`${apiUrl}/api/v1/openapi.json`)
    .then((r) => (r.ok ? r.json() : undefined))
    .catch(() => undefined)) as { info?: { version?: string } } | undefined;
  const me = await api<{ organizationId: string; role?: string; via?: string; plan?: unknown }>(
    apiUrl,
    "GET",
    "/me",
  ).catch((e: Error) => e);
  if (me instanceof Error) hints.push(`The credential did not work: ${me.message}`);
  const data = {
    cli: VERSION,
    apiUrl,
    source: apiSource(flag),
    health,
    apiVersion: spec?.info?.version ?? null,
    key: me instanceof Error ? "invalid" : "valid",
    workspace: me instanceof Error ? null : me.organizationId,
    role: me instanceof Error ? null : (me.role ?? null),
    hints,
    notes,
  };
  return {
    data,
    lines: [
      `CLI        indrava ${VERSION}`,
      `API        ${apiUrl} (from ${data.source})${health ? "" : " — not answering"}`,
      `API spec   ${data.apiVersion ?? "unknown"}`,
      `Credential ${data.key}${me instanceof Error ? "" : ` (${me.via ?? "key"})`}`,
      `Workspace  ${data.workspace ?? "-"}${data.role ? ` (${data.role})` : ""}`,
      ...notes.map((n) => `  ${n}`),
      ...hints.map((h) => `! ${h}`),
    ],
    code: hints.length ? 1 : 0,
  };
}

/** setup links: the link defaults as batch calls, then a dry run of a sample post. */
export async function setupLinks(cmd: SetupLinks & { dryRun?: boolean }, apiUrl: string) {
  const resolved: Resolved = new Map();
  const ids = cmd.channels.length
    ? await resolveChannels(cmd.channels, (p) => api(apiUrl, "GET", p), resolved)
    : undefined;
  const targets = ids ? { channelIds: ids } : "all";
  const settings =
    cmd.domain || (cmd.firstComment && !cmd.shorten)
      ? await api<{ shorten?: boolean; domains?: { host: string; verifiedAt: string | null }[] }>(
          apiUrl,
          "GET",
          "/links/settings",
        )
      : {};
  if (cmd.domain && !settings.domains?.some((d) => d.host === cmd.domain && d.verifiedAt))
    throw new UsageError(
      `${cmd.domain} is not a verified short-link domain of this workspace (indrava links domain setup ${cmd.domain})`,
    );
  const utm = {
    ...(cmd.utmSource && { source: cmd.utmSource }),
    ...(cmd.utmMedium && { medium: cmd.utmMedium }),
  };
  const calls: { method: string; path: string; body: unknown }[] = cmd.firstComment
    ? [
        {
          // the API's preset moves {link} into each template's first comment (keeping the rest)
          method: "POST",
          path: "/links/presets/link-in-first-comment/apply",
          body: {
            channels: targets,
            delayMinutes: cmd.delay ?? 0,
            // the preset sets shortening either way: without --shorten it stays as it is
            shorten: cmd.shorten || !!settings.shorten,
            ...(cmd.utmSource && { utmSource: cmd.utmSource }),
            ...(cmd.utmMedium && { utmMedium: cmd.utmMedium }),
          },
        },
      ]
    : [
        ...(cmd.shorten
          ? [{ method: "PATCH", path: "/links/settings", body: { shorten: true } }]
          : []),
        ...(cmd.utmSource || cmd.utmMedium
          ? [{ method: "PUT", path: "/links/channels/utm", body: { targets, utm, mode: "merge" } }]
          : []),
      ];
  if (!calls.length)
    throw new UsageError(
      "Nothing to set: give --first-comment, --shorten, --utm-source or --utm-medium",
    );
  if (cmd.dryRun) {
    const lines = calls.flatMap(
      (c) => dryRun(apiUrl, { ...c, body: JSON.stringify(c.body) }).lines,
    );
    return { data: { dryRun: true, calls }, lines: [...resolvedLines(resolved), ...lines] };
  }
  const results = [];
  for (const c of calls) results.push(await api<unknown>(apiUrl, c.method, c.path, c.body));
  const channels = await api<Channel[]>(apiUrl, "GET", "/channels?status=active");
  const preview = await api<Parameters<typeof previewTable>[0]>(apiUrl, "POST", "/posts", {
    action: "now",
    dryRun: true,
    copy: { headline: "Sample", body: "A sample post.", link: "https://example.com/" },
    targets: (ids ?? channels.map((c) => c.id)).map((channelId) => ({ channelId })),
  });
  const { table, lines } = previewTable(preview, channels);
  return {
    data: { results, preview: { ...preview, table } },
    lines: [
      ...resolvedLines(resolved),
      `Set (${calls.map((c) => `${c.method} ${c.path}`).join(", ")}). A sample post would go out as:`,
      ...lines,
    ],
  };
}
