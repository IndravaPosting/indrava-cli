#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import {
  COMMANDS,
  type Command,
  helpFor,
  parse,
  saveBody,
  USAGE,
  UsageError,
  type Wait,
} from "#/args.ts";
import { buildRequest } from "#/operations.ts";
import { type Channel, prepare, sha256 } from "#/prepare.ts";
import { store } from "#/store.ts";
import { resumableUpload } from "#/upload.ts";
import { finalSummary, previewRows, type Post as Watched, watch } from "#/wait.ts";

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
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
  };
  if (!res.ok)
    throw new ApiError(
      res.status,
      body.message ?? body.error_description ?? body.error ?? res.statusText,
    );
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
  const res = await fetch(`${apiUrl}/api/v1${path}`, {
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
  return json<T>(res);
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
const prepared = (apiUrl: string, body: Record<string, unknown>, dry?: boolean) =>
  prepare(
    body,
    (path) => api(apiUrl, "GET", path),
    dry ? undefined : (file) => upload(apiUrl, file, true),
  );

type Post = { id: string; status: string; scheduledAt: string | null; parts: { text: string }[] };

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
    (c) =>
      console.log(
        asJson
          ? JSON.stringify(c)
          : [c.channelId ?? `post ${c.postId}`, c.status, c.error ?? c.remoteUrl ?? c.reason ?? ""]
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
    lines: [...captions, ...(outcome.note ? [outcome.note] : [])],
    code: outcome.code,
  };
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
      if (cmd.id === "posts.save" || cmd.id === "posts.validate")
        input = await prepared(apiUrl, input, cmd.dryRun);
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
      return { data: data ?? { ok: true }, lines: rows(data) };
    }
    case "media upload": {
      const id = await upload(apiUrl, cmd.file, cmd.cache);
      return { data: { id }, lines: [id] };
    }
    case "posts import": {
      const data = await api<{ rows: unknown[] }>(apiUrl, "POST", "/posts/import", {
        csv: readFileSync(cmd.file, "utf8"),
        ...(cmd.mode && { mode: cmd.mode }),
        ...(cmd.format && { format: cmd.format }),
        ...(cmd.timezone && { timezone: cmd.timezone }),
        ...(cmd.dryRun && { dryRun: true }),
        ...(cmd.batchKey && { batchKey: cmd.batchKey }),
      });
      return { data, lines: [JSON.stringify(data, null, 2)] };
    }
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
      const body = await prepared(apiUrl, saveBody(cmd, readData), cmd.dryRun);
      if (cmd.preview) {
        const [data, channels] = await Promise.all([
          api<{ problems?: Parameters<typeof previewRows>[0] }>(apiUrl, "POST", "/posts", {
            ...body,
            dryRun: true,
          }),
          api<Channel[]>(apiUrl, "GET", "/channels"),
        ]);
        const table = previewRows(data.problems ?? [], channels);
        const head = ["channel", "text", "link", "first comment", "cover", "problems"];
        return {
          data: { ...data, table },
          lines: [head, ...table.map(Object.values)].map((r) => r.join("\t")),
        };
      }
      if (cmd.dryRun)
        return dryRun(apiUrl, { method: "POST", path: "/posts", body: JSON.stringify(body) });
      const data = await api<{ id: string }>(
        apiUrl,
        "POST",
        "/posts",
        body,
        cmd.idempotencyKey ? { "idempotency-key": cmd.idempotencyKey } : {},
      );
      // stderr: stdout stays the id alone for scripts
      if (cmd.action === "draft" && !cmd.json)
        console.error("Saved as a draft (nothing will publish)");
      if (!cmd.wait) return { data, lines: [data.id] };
      if (!cmd.json) console.log(data.id);
      // schedule and create wait until the post is accepted, not until its time comes
      return follow(
        apiUrl,
        data.id,
        cmd.action === "now" ? "settled" : "accepted",
        cmd.wait,
        cmd.json,
      );
    }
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
  console.error(wantsJson ? JSON.stringify({ error: message, status }) : `indrava: ${message}`);
  if (usage && !wantsJson) console.error("\nRun `indrava help` for usage.");
  process.exitCode = usage ? 2 : status === 401 ? 3 : 1;
}
