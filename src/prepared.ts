import { mkdirSync, openAsBlob, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { type Channel, IndravaError, needsConfirm, prepare, type Resolved } from "@indrava/sdk";
import { UsageError } from "#/args.ts";
import { isFile, sha256 } from "#/prepare.ts";
import { api, dir, sdk } from "#/session.ts";

const mediaCache = join(dir, "media.json");
/**
 * Uploads a file through the resumable upload and gives its media id. An unfinished upload of
 * the same content (sha256, same API) is continued from the server's offset. `cache`: a file
 * uploaded before is not sent again while its id still answers GET /media/{id}.
 */
export async function upload(apiUrl: string, file: string, cache: boolean): Promise<string> {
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
  const { id } = await sdk(apiUrl)
    .uploadFile(await openAsBlob(file), {
      name: basename(file),
      resume: read()[`upload ${key}`],
      onStarted: (uploadId) => remember(`upload ${key}`, uploadId),
    })
    // an upload that fails is a plain failure here, not the API's 401/403 (exit 3, scope hint)
    .catch((e) => {
      throw e instanceof IndravaError ? new Error(e.message) : e;
    });
  remember(`upload ${key}`);
  if (cache) remember(key, id);
  return id;
}

/** A post body as the API takes it: channels by name, local files uploaded (unless a dry run). */
export const prepared = (
  apiUrl: string,
  body: Record<string, unknown>,
  dry?: boolean,
  resolved?: Resolved,
) => {
  const client = sdk(apiUrl);
  return prepare(
    body,
    {
      channels: () => client.channels.list({ status: "active" }),
      sets: () => client.channelSets.list(),
    },
    { isFile, ...(!dry && { upload: (file: string) => upload(apiUrl, file, true) }) },
    resolved,
  );
};

/** What each --channel word became, a line each (stderr for people, `resolved` in --json). */
export const resolvedLines = (resolved: Resolved) =>
  [...resolved].map(([word, to]) => `channel "${word}" → ${to.join(", ")}`);

/** R12-1: a publish or schedule to more than 5 channels, or to "all", is listed and needs a yes. */
export async function confirmTargets(
  apiUrl: string,
  body: Record<string, unknown>,
  resolved: Resolved,
) {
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
