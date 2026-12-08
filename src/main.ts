#!/usr/bin/env node
import { chmodSync, mkdirSync, openAsBlob, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { COMMANDS, type Command, parse, USAGE, UsageError } from "./args.ts";
import { buildRequest } from "@indrava/sdk";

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

function load(): Credential | null {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}
function save(credential: Credential) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(file, JSON.stringify(credential, null, 2), { mode: 0o600 });
  chmodSync(file, 0o600); // the mode above only applies when the file is new
}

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

type Post = { id: string; status: string; scheduledAt: string | null; parts: { text: string }[] };

/** Runs a command; returns the data (for --json) and the lines a person reads. */
async function run(cmd: Command, apiUrl: string): Promise<{ data: unknown; lines: string[] }> {
  switch (cmd.name) {
    case "help":
      return { data: { usage: USAGE }, lines: [USAGE] };
    case "login": {
      const data = await login(cmd, apiUrl);
      return { data, lines: [`Signed in to ${apiUrl}`] };
    }
    case "logout":
      rmSync(file, { force: true });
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
      const input = { ...(cmd.data === undefined ? {} : readData(cmd.data)), ...cmd.input };
      let request: ReturnType<typeof buildRequest>;
      try {
        request = buildRequest(cmd.id, input);
      } catch (e) {
        throw new UsageError((e as Error).message);
      }
      const data = await api<unknown>(apiUrl, request.method, request.path, request.body);
      return { data: data ?? { ok: true }, lines: rows(data) };
    }
    case "media upload": {
      const body = new FormData();
      body.set("file", await openAsBlob(cmd.file), basename(cmd.file));
      // outside /api/v1: the one route that takes a file instead of JSON
      const data = await json<{ id: string }>(
        await fetch(`${apiUrl}/media/upload`, {
          method: "POST",
          headers: { authorization: `Bearer ${await bearer()}` },
          body,
        }),
      );
      return { data, lines: [data.id] };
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
    case "posts save": {
      const data = await api<{ id: string }>(
        apiUrl,
        "POST",
        "/posts",
        {
          parts: cmd.text.map((text, i) => ({ text, ...(i === 0 && { mediaIds: cmd.media }) })),
          targets: cmd.channels.map((channelId) => ({ channelId })),
          action: cmd.action,
          ...(cmd.at && { scheduledAt: cmd.at }),
        },
        cmd.idempotencyKey ? { "idempotency-key": cmd.idempotencyKey } : {},
      );
      return { data, lines: [data.id] };
    }
  }
}

const wantsJson = process.argv.includes("--json");
try {
  const cmd = parse(process.argv.slice(2));
  const apiUrl = (
    cmd.apiUrl ??
    process.env.INDRAVA_API_URL ??
    load()?.apiUrl ??
    "https://api.indrava.net"
  ).replace(/\/$/, "");
  const { data, lines } = await run(cmd, apiUrl);
  console.log(cmd.json ? JSON.stringify(data) : lines.join("\n"));
} catch (e) {
  const usage = e instanceof UsageError;
  const status = e instanceof ApiError ? e.status : undefined;
  const message = e instanceof Error ? e.message : String(e);
  console.error(wantsJson ? JSON.stringify({ error: message, status }) : `indrava: ${message}`);
  if (usage && !wantsJson) console.error("\nRun `indrava help` for usage.");
  process.exitCode = usage ? 2 : status === 401 ? 3 : 1;
}
