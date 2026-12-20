import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { UsageError } from "#/args.ts";
import type { Command } from "#/args-types.ts";
import { retrying } from "#/retry.ts";
import { store } from "#/store.ts";

export class ApiError extends Error {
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

export const dir =
  process.platform === "win32"
    ? join(process.env.APPDATA ?? homedir(), "indrava")
    : join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "indrava");
export const file = join(dir, "cli.json");
export const credentials = store(file);
export const load = () => credentials.load<Credential>();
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

export async function login(cmd: Command & { name: "login" }, apiUrl: string) {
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
export async function bearer(): Promise<string> {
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

export async function api<T>(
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
