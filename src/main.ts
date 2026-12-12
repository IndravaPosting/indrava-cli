#!/usr/bin/env node
import "#/temporal.ts";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import {
  COMMANDS,
  type Command,
  helpFor,
  parse,
  type SetupLinks,
  saveBody,
  USAGE,
  UsageError,
  type Wait,
} from "#/args.ts";
import { cadence, dryRunLine, prepareCsv, readBodies } from "#/import.ts";
import { buildRequest } from "#/operations.ts";
import {
  type Channel,
  channelLabel,
  needsConfirm,
  prepare,
  type Resolved,
  resolveChannels,
  sha256,
} from "#/prepare.ts";
import { retrying } from "#/retry.ts";
import { store } from "#/store.ts";
import { resumableUpload } from "#/upload.ts";
import { VERSION } from "#/version.ts";
import {
  type ChannelPreview,
  channelRows,
  finalSummary,
  issueLines,
  listTable,
  previewRows,
  scheduledLines,
  type Post as Watched,
  watch,
} from "#/wait.ts";
import { resolveAt, showAt, type When } from "#/when.ts";

class ApiError extends Error {
  status: number;
  // the API's error `data` (validation `issues` and the like) and the address called
  data?: unknown;
  url?: string;
  constructor(status: number, message: string, data?: unknown, url?: string) {
    super(message);
    this.status = status;
    this.data = data;
    this.url = url;
  }
}

type Credential = {
  apiUrl: string;
  apiKey?: string;
  // device-flow sign-in: an Atlas access token for the API, refreshed when it runs out
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  tokenEndpoint?: string;
  clientId?: string;
};

const dir =
  process.platform === "win32"
    ? join(process.env.APPDATA ?? homedir(), "indrava")
    : join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "indrava");
const file = join(dir, "cli.json");
const credentials = store(file);
const load = () => credentials.load<Credential>();
const save = (credential: Credential) => credentials.save(credential);

async function json<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & {
    message?: string;
    error_description?: string;
    error?: string;
    data?: unknown;
  };
  if (!res.ok) {
    const message = body.message ?? body.error_description ?? body.error ?? res.statusText;
    // a wrong base URL shows up as this 404: say which address was called
    const where = res.status === 404 && /no such api path/i.test(message) ? `: ${res.url}` : "";
    throw new ApiError(res.status, `${message}${where}`, body.data, res.url || undefined);
  }
  return body;
}
const form = (fields: Record<string, string>) => ({
  method: "POST",
  body: new URLSearchParams(fields),
});

type Tokens = { access_token: string; refresh_token?: string; expires_in: number };
const withTokens = (c: Credential, t: Tokens): Credential => ({
  ...c,
  accessToken: t.access_token,
  refreshToken: t.refresh_token ?? c.refreshToken,
  expiresAt: Date.now() + t.expires_in * 1000,
});

/** RFC 8628: show a code, wait for the user to approve it in the browser. */
async function deviceLogin(apiUrl: string, clientId: string, issuer: string): Promise<Credential> {
  const server = await json<{ device_authorization_endpoint: string; token_endpoint: string }>(
    await fetch(`${issuer}/.well-known/oauth-authorization-server`),
  );
  const device = await json<{
    device_code: string;
    user_code: string;
    verification_uri: string;
    verification_uri_complete?: string;
    expires_in: number;
    interval?: number;
  }>(await fetch(server.device_authorization_endpoint, form({ client_id: clientId })));
  console.error(
    `Open ${device.verification_uri_complete ?? device.verification_uri}\nand confirm the code ${device.user_code}`,
  );
  let wait = (device.interval ?? 5) * 1000;
  const deadline = Date.now() + device.expires_in * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, wait));
    const res = await fetch(
      server.token_endpoint,
      form({
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        device_code: device.device_code,
        client_id: clientId,
      }),
    );
    const body = (await res.json()) as Tokens & { error?: string; error_description?: string };
    if (res.ok) return withTokens({ apiUrl, clientId, tokenEndpoint: server.token_endpoint }, body);
    if (body.error === "slow_down") wait += 5000;
    else if (body.error !== "authorization_pending")
      throw new ApiError(res.status, body.error_description ?? body.error ?? "Sign-in failed");
  }
  throw new ApiError(408, "The code expired before it was confirmed");
}

async function login(cmd: Command & { name: "login" }, apiUrl: string) {
  const meta = cmd.key
    ? {}
    : await json<{ authorization_servers?: string[]; indrava_cli_client_id?: string }>(
        await fetch(`${apiUrl}/.well-known/oauth-protected-resource`),
      );
  const issuer = meta.authorization_servers?.[0];
  if (meta.indrava_cli_client_id && issuer) {
    save(await deviceLogin(apiUrl, meta.indrava_cli_client_id, issuer));
  } else {
    // this server has no device sign-in (or --key): take an API key from the prompt or a pipe
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    const apiKey = (await rl.question("API key: ")).trim();
    rl.close();
    if (!apiKey) throw new UsageError("No API key given");
    save({ apiUrl, apiKey });
  }
  // prove it works before saying so: this answers for any valid credential
  await api(apiUrl, "GET", "/me");
  return { ok: true, apiUrl, stored: file };
}

/** The bearer for a request: $INDRAVA_API_KEY, the stored key, or the stored token (refreshed if stale). */
async function bearer(): Promise<string> {
  if (process.env.INDRAVA_API_KEY) return process.env.INDRAVA_API_KEY;
  const c = load();
  if (c?.apiKey) return c.apiKey;
  if (!c?.accessToken) throw new ApiError(401, "Not signed in. Run: indrava login");
  if ((c.expiresAt ?? 0) > Date.now() + 30_000) return c.accessToken;
  if (!c.refreshToken || !c.tokenEndpoint || !c.clientId)
    throw new ApiError(401, "The sign-in expired. Run: indrava login");
  const res = await fetch(
    c.tokenEndpoint,
    form({ grant_type: "refresh_token", refresh_token: c.refreshToken, client_id: c.clientId }),
  );
  if (!res.ok) throw new ApiError(401, "The sign-in expired. Run: indrava login");
  const next = withTokens(c, (await res.json()) as Tokens);
  save(next); // the refresh token rotates: the old one is dead now
  return next.accessToken ?? "";
}

async function api<T>(
  apiUrl: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const send = async () =>
    fetch(`${apiUrl}/api/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await bearer()}`,
        // posts made here are marked as made with the CLI
        "x-indrava-client": "cli",
        ...(body ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      ...(body ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
    });
  // a gateway hiccup is retried where sending twice changes nothing: reads, dry runs, validate
  const text = typeof body === "string" ? body : JSON.stringify(body ?? {});
  const safe = method === "GET" || /"dryRun":\s*true/.test(text) || path.endsWith("/validate");
  return json<T>(await retrying(send, safe));
}

/** The --data value as an object: JSON text, `@file`, or `-` for standard input. */
function readData(data: string): Record<string, unknown> {
  const text =
    data === "-"
      ? readFileSync(0, "utf8")
      : data.startsWith("@")
        ? readFileSync(data.slice(1), "utf8")
        : data;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new UsageError("--data is not JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new UsageError("--data must be a JSON object");
  return parsed as Record<string, unknown>;
}

// a row per item: its plain values, tab-separated (--json has everything)
const cell = (v: unknown) => (v === null || typeof v === "object" ? [] : [String(v)]);
const rows = (data: unknown): string[] =>
  Array.isArray(data)
    ? data.map((row) =>
        row && typeof row === "object" ? Object.values(row).flatMap(cell).join("\t") : String(row),
      )
    : data === undefined
      ? ["Done"]
      : [JSON.stringify(data, null, 2)];

/** --dry-run: what would have been sent. */
function dryRun(apiUrl: string, r: { method: string; path: string; body?: string }) {
  const data = {
    dryRun: true,
    method: r.method,
    url: `${apiUrl}/api/v1${r.path}`,
    ...(r.body && { body: JSON.parse(r.body) }),
  };
  return {
    data,
    lines: [`${data.method} ${data.url}`, ...(r.body ? [JSON.stringify(data.body, null, 2)] : [])],
  };
}

/** --client Crossly: the id of the client by that name (any case). */
async function clientId(apiUrl: string, name: string): Promise<string> {
  const list = await api<{ id: string; name: string }[]>(apiUrl, "GET", "/clients");
  const found = list.filter((c) => c.name.toLowerCase() === name.toLowerCase());
  if (found.length !== 1)
    throw new UsageError(
      found.length ? `Several clients are named ${name}` : `No client named ${name}`,
    );
  return (found[0] as { id: string }).id;
}

const mediaCache = join(dir, "media.json");
/**
 * Uploads a file through the resumable upload and gives its media id. An unfinished upload of
 * the same content (sha256, same API) is continued from the server's offset. `cache`: a file
 * uploaded before is not sent again while its id still answers GET /media/{id}.
 */
async function upload(apiUrl: string, file: string, cache: boolean): Promise<string> {
  const read = (): Record<string, string> => {
    try {
      return JSON.parse(readFileSync(mediaCache, "utf8"));
    } catch {
      return {};
    }
  };
  const remember = (k: string, v?: string) => {
    const { [k]: _, ...rest } = read();
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(mediaCache, JSON.stringify(v ? { ...rest, [k]: v } : rest, null, 2), {
      mode: 0o600,
    });
  };
  const key = `${apiUrl} ${await sha256(file)}`;
  const known = cache && read()[key];
  if (known) {
    const still = await api(apiUrl, "GET", `/media/${encodeURIComponent(known)}`).then(
      () => true,
      () => false,
    );
    if (still) return known;
  }
  const id = await resumableUpload(file, {
    base: apiUrl,
    bearer,
    resume: read()[`upload ${key}`],
    started: (uploadId) => remember(`upload ${key}`, uploadId),
  });
  remember(`upload ${key}`);
  if (cache) remember(key, id);
  return id;
}

/** A post body as the API takes it: channels by name, local files uploaded (unless a dry run). */
const prepared = (
  apiUrl: string,
  body: Record<string, unknown>,
  dry?: boolean,
  resolved?: Resolved,
) =>
  prepare(
    body,
    (path) => api(apiUrl, "GET", path),
    dry ? undefined : (file) => upload(apiUrl, file, true),
    resolved,
  );

/** What each --channel word became, a line each (stderr for people, `resolved` in --json). */
const resolvedLines = (resolved: Resolved) =>
  [...resolved].map(([word, to]) => `channel "${word}" → ${to.join(", ")}`);

/** R12-1: a publish or schedule to more than 5 channels, or to "all", is listed and needs a yes. */
async function confirmTargets(apiUrl: string, body: Record<string, unknown>, resolved: Resolved) {
  const ids = ((body.targets as { channelId: string }[] | undefined) ?? []).map((t) => t.channelId);
  if (ids.length <= 5 && !resolved.has("all") && !resolved.has("all+broadcast")) return;
  const list = needsConfirm(ids, await api<Channel[]>(apiUrl, "GET", "/channels"), resolved);
  if (!list) return;
  const said = `This goes to ${ids.length} channel${ids.length === 1 ? "" : "s"}:\n${list.map((l) => `  ${l}`).join("\n")}`;
  if (!process.stdin.isTTY)
    throw new UsageError(`${said}\nNo terminal to ask: add --yes to go ahead`);
  console.error(said);
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const answer = await rl.question("Go ahead? [y/N] ");
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) throw new UsageError("Stopped: nothing was sent");
}

/** channels connect: a one-provider invite link, an OAuth sign-in URL, or typed fields. */
async function channelsConnect(cmd: Command & { name: "channels connect" }, apiUrl: string) {
  const send = <T>(path: string, body: unknown) => api<T>(apiUrl, "POST", path, body);
  const dry = (path: string, body: unknown) =>
    dryRun(apiUrl, { method: "POST", path, body: JSON.stringify(body) });
  if (cmd.invite) {
    const body = {
      provider: cmd.provider,
      ...(cmd.clientName && { clientId: await clientId(apiUrl, cmd.clientName) }),
      ...(cmd.expiresIn && { expiresIn: cmd.expiresIn }),
    };
    if (cmd.dryRun) return dry("/channels/invites", body);
    const invite = await send<{ id: string; url: string; expiresAt?: string }>(
      "/channels/invites",
      body,
    );
    console.error("Send this link to the account's owner:");
    return { data: invite, lines: [invite.url] };
  }
  type Field = { key: string; label: string; optional?: boolean };
  const providers = await api<
    { id: string; connect: "oauth" | "fields"; connectFields: Field[]; oauthFields?: Field[] }[]
  >(apiUrl, "GET", "/channels/providers");
  const p = providers.find((x) => x.id === cmd.provider);
  if (!p)
    throw new UsageError(
      `Unknown provider "${cmd.provider}"; one of: ${providers.map((x) => x.id).join(", ")}`,
    );
  const wanted = (p.connect === "oauth" ? p.oauthFields : p.connectFields) ?? [];
  const missing = wanted.filter((f) => !f.optional && !(f.key in cmd.fields));
  if (missing.length)
    throw new UsageError(
      [
        `${p.id} needs these fields (--field key=value):`,
        ...wanted.map((f) => `  ${f.key}\t${f.label}${f.optional ? " (optional)" : ""}`),
      ].join("\n"),
    );
  if (p.connect === "fields") {
    const body = { provider: p.id, credentials: cmd.fields };
    if (cmd.dryRun) return dry("/channels/connect", body);
    const c = await send<Channel & { status: string }>("/channels/connect", body);
    return { data: c, lines: [`Connected ${channelLabel(c)} (${c.id})`] };
  }
  const body = { provider: p.id, fields: cmd.fields };
  if (cmd.dryRun) return dry("/channels/oauth/start", body);
  const start = await send<{ url: string; connectionId: string }>("/channels/oauth/start", body);
  console.error(
    `Sign in at the URL below; the app's Channels screen finishes the connection (or: indrava connections complete --connection-id ${start.connectionId})`,
  );
  if (cmd.open && process.stdout.isTTY)
    spawn(process.platform === "darwin" ? "open" : "xdg-open", [start.url], {
      stdio: "ignore",
      detached: true,
    })
      .on("error", () => {})
      .unref();
  return { data: start, lines: [start.url] };
}

type Skipped = { skipped?: { channel: string; code: string; message: string }[] };
/** Each channel the API left out (`skipped`), with its reason. */
const leftOut = (data: unknown) =>
  ((data as Skipped).skipped ?? []).map((s) => `Left out ${s.channel} (${s.code}): ${s.message}`);

/** The answer of POST /posts with dryRun as a table: `channels[]`, else the older `problems`. */
function previewTable(
  data: { channels?: ChannelPreview[]; problems?: Parameters<typeof previewRows>[0] },
  channels: Channel[],
) {
  const table = data.channels
    ? channelRows(data.channels, channels)
    : previewRows(data.problems ?? [], channels);
  const head = data.channels
    ? ["channel", "text", "link", "first comment", "pin", "problems"]
    : ["channel", "text", "link", "first comment", "cover", "problems"];
  return { table, lines: [head, ...table.map(Object.values)].map((r) => r.join("\t")) };
}

/** Where the API address came from, for doctor. */
const apiSource = (flag?: string) =>
  flag
    ? "--api-url"
    : process.env.INDRAVA_API_URL
      ? "$INDRAVA_API_URL"
      : load()?.apiUrl
        ? "login"
        : "default";

async function doctor(apiUrl: string, flag?: string) {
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
async function setupLinks(cmd: SetupLinks & { dryRun?: boolean }, apiUrl: string) {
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

type Post = {
  id: string;
  status: string;
  scheduledAt: string | null;
  parts: { text: string }[];
  targets?: unknown[];
};

/** The workspace's timezone (whoami), asked once per run. */
let zone: Promise<string> | undefined;
const workspaceZone = (apiUrl: string) =>
  (zone ??= api<{ timezone?: string }>(apiUrl, "GET", "/me").then((m) => m.timezone || "UTC"));

/** --at in local time as UTC ISO: --timezone, else the workspace's zone. */
async function atFor(apiUrl: string, w: When) {
  try {
    return resolveAt(w, w.zone ?? (await workspaceZone(apiUrl)));
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new UsageError((e as Error).message);
  }
}

/** "Scheduled: 2026-12-12 20:00 EST (2026-12-13 01:00Z)", or nothing without a time. */
async function scheduledLine(apiUrl: string, at: unknown) {
  if (typeof at !== "string" || !at) return [];
  const z = await workspaceZone(apiUrl).catch(() => "UTC");
  return [`Scheduled: ${showAt(at, z)}`];
}

/** --wait / posts watch: a line per status change, then the outcome and its exit code. */
async function follow(
  apiUrl: string,
  id: string,
  until: "settled" | "accepted",
  wait: Wait,
  asJson: boolean,
) {
  const outcome = await watch(
    () => api<Watched>(apiUrl, "GET", `/posts/${encodeURIComponent(id)}`),
    { until, ...wait },
    // with --json, stdout is the one final object; each change goes to stderr as NDJSON
    (c) =>
      asJson
        ? console.error(JSON.stringify(c))
        : console.log(
            [c.channelId ?? `post ${c.postId}`, c.status, c.error ?? c.remoteUrl ?? c.reason ?? ""]
              .join("\t")
              .trimEnd(),
          ),
  );
  const links = await api<Parameters<typeof finalSummary>[1]>(
    apiUrl,
    "GET",
    `/links?postId=${encodeURIComponent(id)}`,
  ).catch(() => []);
  const targets = finalSummary(outcome.post, links);
  // the caption TikTok's inbox does not carry: printed to paste in the app
  const captions = targets.flatMap((t) =>
    t.inboxCaption ? [`TikTok inbox caption (${t.channelId}):`, t.inboxCaption, ""] : [],
  );
  const when =
    outcome.post.status === "scheduled"
      ? scheduledLines(outcome.post, await workspaceZone(apiUrl).catch(() => "UTC"))
      : [];
  return {
    data: {
      id,
      exitCode: outcome.code,
      targets,
      ...(outcome.note && { note: outcome.note }),
      ...(outcome.code === 2 && {
        timedOut: true,
        summary: outcome.summary,
        waiting: outcome.waiting,
      }),
      post: outcome.post,
    },
    // the summary line last
    lines: [...captions, ...(outcome.note ? [outcome.note] : []), ...when],
    code: outcome.code,
  };
}

type ImportCmd = Extract<Command, { name: "posts import" }>;
type Problem = { message: string; severity?: string };

/** posts import: a CSV through POST /posts/import, JSON or NDJSON bodies one by one through POST /posts. */
async function importPosts(cmd: ImportCmd, apiUrl: string) {
  const text = readFileSync(cmd.file, "utf8");
  const zone = cmd.timezone ?? (cmd.every ? await workspaceZone(apiUrl) : "UTC");
  const plan = cmd.every ? { every: cmd.every, at: cmd.at, start: cmd.start, zone } : undefined;
  const bodies = readBodies(text);
  if (!bodies) {
    if (plan && cmd.format && cmd.format !== "YYYY-MM-DD HH:mm")
      throw new UsageError("--every writes dates as YYYY-MM-DD HH:mm: leave --format out");
    const data = await api<{
      rows: {
        line: number;
        at: string | null;
        channelIds?: string[];
        errors: Problem[];
        warnings: Problem[];
      }[];
    }>(apiUrl, "POST", "/posts/import", {
      csv: await prepareCsv(text, (f) => upload(apiUrl, f, true), plan),
      ...(cmd.mode && { mode: cmd.mode }),
      ...(cmd.format && { format: cmd.format }),
      ...(cmd.timezone && { timezone: cmd.timezone }),
      ...(cmd.dryRun && { dryRun: true }),
      ...(cmd.batchKey && { batchKey: cmd.batchKey }),
    });
    if (!cmd.dryRun) return { data, lines: [JSON.stringify(data, null, 2)] };
    const names = new Map(
      (await api<Channel[]>(apiUrl, "GET", "/channels")).map((c) => [c.id, channelLabel(c)]),
    );
    return {
      data,
      lines: data.rows.map((r) =>
        dryRunLine(
          `line ${r.line}`,
          r.at,
          zone,
          (r.channelIds ?? []).map((id) => names.get(id) ?? id),
          [...r.errors, ...r.warnings].map((p) => p.message),
        ),
      ),
    };
  }
  const open = bodies.filter((b) => !b.scheduledAt);
  const times = plan ? cadence(plan, open.length) : [];
  const results: Record<string, unknown>[] = [];
  const lines: string[] = [];
  for (const [i, raw] of bodies.entries()) {
    const n = i + 1;
    const at = (raw.scheduledAt as string | undefined) ?? times[open.indexOf(raw)];
    try {
      const resolved: Resolved = new Map();
      const body = await prepared(
        apiUrl,
        { ...raw, ...(at && { scheduledAt: at }) },
        false,
        resolved,
      );
      if (cmd.dryRun) {
        const { action: _, scheduledAt: __, idempotencyKey: ___, ...check } = body;
        const v = await api<{
          problems: Problem[];
          channels: { provider: string; name: string }[];
          skipped?: { channel: string; code: string }[];
        }>(apiUrl, "POST", "/posts/validate", { ...check, preview: true });
        results.push({ post: n, scheduledAt: at ?? null, ...v });
        lines.push(
          dryRunLine(
            `#${n}`,
            at && new Date(at).toISOString(),
            zone,
            v.channels.map(channelLabel),
            [
              ...v.problems.filter((p) => p.severity !== "info").map((p) => p.message),
              ...(v.skipped ?? []).map((k) => `left out ${k.channel} (${k.code})`),
            ],
          ),
        );
        continue;
      }
      const action =
        body.action ?? (cmd.mode === "draft" || cmd.mode === "queue" ? "draft" : "schedule");
      if (action !== "draft" && !cmd.yes) await confirmTargets(apiUrl, body, resolved);
      const saved = await api<{ id: string; status?: string }>(apiUrl, "POST", "/posts", {
        ...body,
        action,
        ...(cmd.batchKey && !body.idempotencyKey && { idempotencyKey: `${cmd.batchKey}:${n}` }),
      });
      if (cmd.mode === "queue" && !raw.action)
        // a set's channels that cannot publish come off the draft instead of failing the row
        await api(apiUrl, "POST", `/posts/${encodeURIComponent(saved.id)}/enqueue`, {
          ...(body.skipBlocked === true && { skipBlocked: true }),
        });
      results.push({ post: n, id: saved.id, status: saved.status, scheduledAt: at ?? null });
      lines.push(
        [
          `#${n}`,
          saved.id,
          cmd.mode === "queue" ? "queued" : (saved.status ?? action),
          at ?? "-",
        ].join("\t"),
      );
    } catch (e) {
      // one bad post does not stop the others; the exit code says some failed
      results.push({ post: n, status: "failed", error: (e as Error).message });
      lines.push([`#${n}`, "-", "failed", (e as Error).message].join("\t"));
    }
  }
  return { data: results, lines, ...(results.some((r) => r.status === "failed") && { code: 1 }) };
}

/** Runs a command; returns the data (for --json) and the lines a person reads. */
async function run(
  cmd: Command,
  apiUrl: string,
): Promise<{ data: unknown; lines: string[]; code?: number }> {
  switch (cmd.name) {
    case "help": {
      const usage = (cmd.topic && helpFor(cmd.topic)) || USAGE;
      return { data: { usage }, lines: [usage] };
    }
    case "login": {
      const data = await login(cmd, apiUrl);
      return { data, lines: [`Signed in to ${apiUrl}`] };
    }
    case "version":
      return { data: { version: VERSION }, lines: [VERSION] };
    case "doctor":
      return doctor(apiUrl, cmd.apiUrl);
    case "setup links":
      return setupLinks(cmd, apiUrl);
    case "logout":
      credentials.clear();
      return { data: { ok: true }, lines: ["Signed out"] };
    case "commands": {
      const width = Math.max(...COMMANDS.map((c) => c.command.length));
      return {
        data: COMMANDS,
        lines: COMMANDS.map((c) => `${c.command.padEnd(width)}  ${c.summary}`),
      };
    }
    case "call": {
      // flags win over --data: the file is the base, the command line the change
      let input = { ...(cmd.data === undefined ? {} : readData(cmd.data)), ...cmd.input };
      if (cmd.clientName) input.clientId = await clientId(apiUrl, cmd.clientName);
      if (cmd.when) input.scheduledAt = await atFor(apiUrl, cmd.when);
      if (cmd.id === "posts.save" || cmd.id === "posts.validate") {
        const resolved: Resolved = new Map();
        input = await prepared(apiUrl, input, cmd.dryRun, resolved);
        const sends = ["now", "schedule"].includes(String(input.action)) && !input.dryRun;
        if (cmd.id === "posts.save" && sends && !cmd.dryRun && !cmd.yes)
          await confirmTargets(apiUrl, input, resolved);
      }
      if (cmd.mergeDefaults) {
        const current = await api<{ defaults?: object }>(
          apiUrl,
          "GET",
          `/channels/${encodeURIComponent(String(input.id))}`,
        );
        input.defaults = { ...current.defaults, ...(input.defaults as object) };
      }
      let request: ReturnType<typeof buildRequest>;
      try {
        request = buildRequest(cmd.id, input);
      } catch (e) {
        throw new UsageError((e as Error).message);
      }
      if (cmd.dryRun && request.method !== "GET") return dryRun(apiUrl, request);
      const data = await api<unknown>(apiUrl, request.method, request.path, request.body);
      const saved = data as { id?: string; dryRun?: boolean } | undefined;
      if (cmd.wait && !saved?.dryRun) {
        const id = cmd.id === "posts.retry" ? String(input.id) : saved?.id;
        if (id) {
          // a post saved to go out now is followed until it is out; any other until accepted
          const until = cmd.id === "posts.save" && input.action !== "now" ? "accepted" : "settled";
          if (cmd.id === "posts.save" && !cmd.json) console.log(id);
          return follow(apiUrl, id, until, cmd.wait, cmd.json);
        }
      }
      // the snippets as they are, ready to paste
      if (cmd.id === "links.domainSetup") {
        const setup = data as { steps: { title: string; file?: string; snippet: string }[] };
        const lines = setup.steps.flatMap((s) => [
          `# ${s.title}${s.file ? ` (${s.file})` : ""}`,
          s.snippet,
          "",
        ]);
        if (!cmd.write) return { data, lines };
        // one step is a file as it is (middleware.js, nginx.conf); several keep their headings
        const only = setup.steps.length === 1 ? setup.steps[0] : undefined;
        writeFileSync(cmd.write, only ? `${only.snippet}\n` : lines.join("\n"));
        return { data, lines: [`Wrote ${cmd.write}`] };
      }
      if (cmd.id === "channels.list") {
        // a header and the columns a person reads; --fields picks them, also for --json
        const fields = cmd.fields ?? ["id", "provider", "handle", "name", "status", "clientId"];
        const list = (data as Record<string, unknown>[]).map((c) =>
          Object.fromEntries(fields.map((f) => [f, c[f] ?? null])),
        );
        return {
          data: cmd.fields ? list : data,
          lines: [
            fields.map((f) => (f === "clientId" ? "client" : f)),
            ...list.map((c) => fields.map((f) => cell(c[f])[0] ?? "-")),
          ].map((r) => r.join("\t")),
        };
      }
      return { data: data ?? { ok: true }, lines: rows(data) };
    }
    case "media upload": {
      const id = await upload(apiUrl, cmd.file, cmd.cache);
      return { data: { id }, lines: [id] };
    }
    case "posts import":
      return importPosts(cmd, apiUrl);
    case "analytics overview": {
      const query = new URLSearchParams({ from: cmd.from, to: cmd.to });
      const data = await api<Record<string, unknown>>(
        apiUrl,
        "GET",
        `/analytics/overview?${query}`,
      );
      return { data, lines: [JSON.stringify(data, null, 2)] };
    }
    case "posts list": {
      const query = new URLSearchParams(cmd.status.map((s) => ["status[]", s]));
      if (cmd.limit) query.set("limit", String(cmd.limit));
      const data = await api<Post[]>(apiUrl, "GET", `/posts?${query}`);
      if (cmd.table) {
        const z = await workspaceZone(apiUrl).catch(() => "UTC");
        return { data, lines: listTable(data, z) };
      }
      return {
        data,
        lines: data.map((p) =>
          [p.id, p.status, p.scheduledAt ?? "-", (p.parts[0]?.text ?? "").slice(0, 60)].join("\t"),
        ),
      };
    }
    case "connect": {
      const body = {
        provider: cmd.provider,
        maxUses: 1,
        ...(cmd.clientName && { clientId: await clientId(apiUrl, cmd.clientName) }),
        ...(cmd.expiresIn && { expiresIn: cmd.expiresIn }),
      };
      if (cmd.dryRun)
        return dryRun(apiUrl, {
          method: "POST",
          path: "/channels/invites",
          body: JSON.stringify(body),
        });
      const invite = await api<{ id: string; url: string }>(
        apiUrl,
        "POST",
        "/channels/invites",
        body,
      );
      console.error(
        `Send this link to the account's owner:\n${invite.url}\nWaiting until it is used (Ctrl-C stops waiting; the link keeps working)...`,
      );
      for (;;) {
        await new Promise((r) => setTimeout(r, 3000));
        const state = await api<{ status: string; channelIds: string[] }>(
          apiUrl,
          "GET",
          `/channels/invites/${invite.id}`,
        );
        if (state.status === "pending" && !state.channelIds.length) continue;
        if (!state.channelIds.length) throw new ApiError(410, `The link ${state.status} unused`);
        return { data: { ...state, url: invite.url }, lines: state.channelIds };
      }
    }
    case "posts save": {
      if (cmd.when) cmd = { ...cmd, at: await atFor(apiUrl, cmd.when) };
      const resolved: Resolved = new Map();
      const body = await prepared(apiUrl, saveBody(cmd, readData), cmd.dryRun, resolved);
      if (cmd.textOnly) body.ignore = ["media"];
      if (cmd.skipBlocked) body.skipBlocked = true;
      const said = resolvedLines(resolved);
      if (cmd.printBody) console.error(JSON.stringify(body, null, 2));
      if (cmd.preview) {
        const [data, channels] = await Promise.all([
          api<Parameters<typeof previewTable>[0]>(apiUrl, "POST", "/posts", {
            ...body,
            dryRun: true,
          }),
          api<Channel[]>(apiUrl, "GET", "/channels"),
        ]);
        const { table, lines } = previewTable(data, channels);
        return {
          data: { ...data, table, resolved: Object.fromEntries(resolved) },
          lines: [
            ...said,
            ...(await scheduledLine(apiUrl, body.scheduledAt)),
            ...lines,
            ...leftOut(data),
          ],
        };
      }
      if (cmd.dryRun)
        return dryRun(apiUrl, { method: "POST", path: "/posts", body: JSON.stringify(body) });
      if (cmd.action !== "draft" && !cmd.yes) await confirmTargets(apiUrl, body, resolved);
      const data = await api<{ id: string }>(
        apiUrl,
        "POST",
        "/posts",
        body,
        cmd.idempotencyKey ? { "idempotency-key": cmd.idempotencyKey } : {},
      );
      // stderr: stdout stays the id alone for scripts
      if (!cmd.json) for (const line of leftOut(data)) console.error(line);
      if (cmd.action === "draft" && !cmd.json)
        console.error("Saved as a draft (nothing will publish)");
      if (!cmd.wait) return { data, lines: [data.id] };
      if (!cmd.json) console.log(data.id);
      if (!cmd.json) for (const line of said) console.error(line);
      // schedule and create wait until the post is accepted, not until its time comes
      const followed = await follow(
        apiUrl,
        data.id,
        cmd.action === "now" ? "settled" : "accepted",
        cmd.wait,
        cmd.json,
      );
      // the channels left out are no targets of the post: --wait --json names them still
      const { skipped } = data as Skipped;
      return skipped?.length ? { ...followed, data: { ...followed.data, skipped } } : followed;
    }
    case "channels connect":
      return channelsConnect(cmd, apiUrl);
    case "posts watch":
      return follow(apiUrl, cmd.id, "settled", cmd.wait, cmd.json);
  }
}

const wantsJson = process.argv.includes("--json");
// --api-url, then $INDRAVA_API_URL, then the API logged in to, then the hosted API
// a base given with /api/v1 (the form used up to 0.2.2) is the same API: the CLI adds it itself
const apiUrlFor = (flag = argValue("--api-url")) =>
  (flag ?? process.env.INDRAVA_API_URL ?? load()?.apiUrl ?? "https://api.indrava.net")
    .replace(/\/+$/, "")
    .replace(/\/api\/v1$/, "");
function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
}
try {
  const cmd = parse(process.argv.slice(2));
  const apiUrl = apiUrlFor(cmd.apiUrl);
  const { data, lines, code } = await run(cmd, apiUrl);
  if (cmd.json || lines.length) console.log(cmd.json ? JSON.stringify(data) : lines.join("\n"));
  if (code) process.exitCode = code;
} catch (e) {
  const usage = e instanceof UsageError;
  const status = e instanceof ApiError ? e.status : undefined;
  // a network failure says where it tried to go: "fetch failed" alone hides a wrong --api-url
  const cause = e instanceof TypeError && (e.cause as { code?: string } | undefined)?.code;
  const message =
    e instanceof TypeError && e.message === "fetch failed"
      ? `fetch failed: ${apiUrlFor()}${cause ? ` (${cause})` : ""}`
      : e instanceof Error
        ? e.message
        : String(e);
  const failed = e instanceof ApiError ? e : undefined;
  const details = issueLines(failed?.data);
  const data = failed?.data as { issues?: unknown } | undefined;
  console.error(
    wantsJson
      ? JSON.stringify({
          error: message,
          status,
          ...(failed?.url && { url: failed.url }),
          ...(data?.issues !== undefined && { issues: data.issues }),
          ...(data !== undefined && { data }),
        })
      : [`indrava: ${message}`, ...details.map((d) => `  ${d}`)].join("\n"),
  );
  if (usage && !wantsJson) console.error("\nRun `indrava help` for usage.");
  if (!usage && !wantsJson) console.error(`indrava ${VERSION} · ${apiUrlFor()}`);
  process.exitCode = usage ? 2 : status === 401 ? 3 : 1;
}
