// What the CLI does to a post body before it is sent: channels by name, local files uploaded,
// and a post-level `campaign` turned into each target's utm_campaign.
import { createHash } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import { UsageError } from "#/args.ts";

export type Channel = {
  id: string;
  name: string;
  provider: string;
  handle?: string | null;
  broadcast?: boolean;
};
export type ChannelSet = { id: string; name: string; channelIds: string[] };
type Get = <T>(path: string) => Promise<T>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const same = (a: string | null | undefined, b: string) =>
  !!a && a.toLowerCase() === b.toLowerCase();
/** A channel as every table and message prints it: `provider @handle`, else `provider name`. */
export const channelLabel = (c: {
  provider: string;
  name?: string | null;
  handle?: string | null;
}) => `${c.provider} ${c.handle ? `@${c.handle.replace(/^@/, "")}` : (c.name ?? "")}`.trimEnd();
const label = (c: Channel) => `${c.id}  ${channelLabel(c)}`;
// partner broadcast channels fan out to other people's servers: only "all+broadcast" takes them
// (the provider check: APIs before `broadcast` was in GET /channels)
const broadcast = (c: Channel) => c.broadcast ?? c.provider.endsWith("-broadcast");

/**
 * The channels one `--channel` word stands for, first match wins: `all`, a channel id, a
 * channel set's name (all of them), an exact `@handle`, an exact channel name (or handle
 * without the @), a platform id (`instagram`). Several channels for one word is ambiguous: a
 * post must never go to an account nobody meant.
 */
export function match(spec: string, channels: Channel[], sets: ChannelSet[]): string[] {
  if (spec === "all") return channels.filter((c) => !broadcast(c)).map((c) => c.id);
  if (spec === "all+broadcast") return channels.map((c) => c.id);
  const byId = channels.find((c) => c.id === spec);
  if (byId) return [byId.id];
  const set = sets.find((s) => same(s.name, spec));
  if (set) return set.channelIds;
  const bare = spec.replace(/^@/, "");
  const found = spec.startsWith("@")
    ? channels.filter((c) => same(c.handle?.replace(/^@/, ""), bare))
    : ([
        channels.filter((c) => same(c.name, spec)),
        channels.filter((c) => same(c.handle?.replace(/^@/, ""), spec)),
        channels.filter((c) => c.provider === spec),
      ].find((l) => l.length) ?? []);
  if (found.length === 1) return [(found[0] as Channel).id];
  throw new UsageError(
    found.length
      ? `"${spec}" matches ${found.length} channels; name one by id or @handle:\n${found.map(label).join("\n")}`
      : `No channel matches "${spec}" ("indrava channels list" shows them)`,
  );
}

/** What each word stood for, as `provider @handle (id)`: printed so a person sees where it goes. */
export type Resolved = Map<string, string[]>;

/** Every word to channel ids, with one GET /channels (and /sets) only when a word is not an id. */
export async function resolveChannels(
  specs: string[],
  get: Get,
  resolved?: Resolved,
  onSet?: () => void,
): Promise<string[]> {
  if (specs.every((s) => UUID.test(s))) return specs;
  const [channels, sets] = await Promise.all([
    get<Channel[]>("/channels?status=active"),
    get<ChannelSet[]>("/sets").catch(() => []),
  ]);
  return [
    ...new Set(
      specs.flatMap((s) => {
        const ids = match(s, channels, sets);
        if (!channels.some((c) => c.id === s) && sets.some((x) => same(x.name, s))) onSet?.();
        const name = (id: string) => {
          const c = channels.find((x) => x.id === id);
          return c ? `${channelLabel(c)} (${id})` : id;
        };
        resolved?.set(s, ids.map(name));
        return ids;
      }),
    ),
  ];
}

/**
 * The channels a publish or schedule goes to, when they need a yes first: more than 5, or
 * "all" was used. Undefined when no confirmation is needed.
 */
export function needsConfirm(
  ids: string[],
  channels: Channel[],
  resolved: Resolved,
): string[] | undefined {
  if (ids.length <= 5 && !resolved.has("all") && !resolved.has("all+broadcast")) return;
  return ids.map((id) => {
    const c = channels.find((x) => x.id === id);
    return c ? `${channelLabel(c)} (${id})` : id;
  });
}

export const sha256 = (file: string) =>
  new Promise<string>((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file)
      .on("data", (d) => hash.update(d))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });

const isFile = (v: unknown): v is string =>
  typeof v === "string" && existsSync(v) && statSync(v).isFile();

type Part = { text?: string; mediaIds?: string[] };
type Target = { channelId: string; parts?: Part[] | null; settings?: Record<string, unknown> };

/**
 * `channels` ("all" or words) and every target's `channelId` word become targets with ids;
 * local paths in `media` (a list, or `{ video, image, cover, captions }`) and in any `mediaIds`
 * are uploaded (`upload` gives the id); `campaign` fills utm_campaign on each target that names
 * none. `upload` absent (a dry run): paths stay as written.
 */
export async function prepare(
  body: Record<string, unknown>,
  get: Get,
  upload?: (file: string) => Promise<string>,
  resolved?: Resolved,
): Promise<Record<string, unknown>> {
  const { channels, media, campaign, text, ...rest } = body;
  const out: Record<string, unknown> = { ...rest };
  // a top-level "text" is the first part's text, as `posts schedule --text` sends it
  if (text !== undefined) {
    if (out.parts) throw new UsageError('give "text" or "parts", not both');
    out.parts = [{ text: String(text) }];
  }
  const given = (rest.targets as Target[] | undefined) ?? [];
  const words = [
    ...given.map((t) => t.channelId),
    ...(channels === undefined ? [] : [channels].flat().map(String)),
  ];
  const sets: string[] = [];
  if (words.length) {
    const targets: Target[] = [];
    // a word may stand for several channels: each gets the target's settings and parts
    for (const t of [...given, ...words.slice(given.length).map((channelId) => ({ channelId }))])
      for (const channelId of await resolveChannels([t.channelId], get, resolved, () => {
        sets.push(t.channelId);
      }))
        if (!targets.some((x) => x.channelId === channelId)) targets.push({ ...t, channelId });
    out.targets = targets;
    // the API leaves a set's blocked channels out by default; it only sees ids, so say so here
    if (sets.length && out.skipBlocked === undefined) out.skipBlocked = true;
    // the set's name too: the API names back its channels this key may not post to (`skipped`)
    if (sets.length) out.channels = [...new Set(sets)];
    // the API refuses partner channels by id unless told: here they can only have come from a
    // word naming them or "all+broadcast" ("all" never takes them), so the user meant them
    if (words.some((w) => w !== "all")) out.includeBroadcast = true;
  }
  const id = async (v: unknown) => (isFile(v) && upload ? upload(v) : String(v));
  const ids = (list: unknown[] = []) => Promise.all(list.map(id));
  const files =
    media && typeof media === "object" && !Array.isArray(media)
      ? (media as Record<string, unknown>)
      : undefined;
  const extra = await ids(
    files ? [files.video, files.image].filter(Boolean) : media === undefined ? [] : [media].flat(),
  );
  const parts = async (list?: Part[] | null) =>
    list && Promise.all(list.map(async (p) => ({ ...p, mediaIds: await ids(p.mediaIds) })));
  const shared =
    (await parts(out.parts as Part[] | undefined)) ??
    (extra.length ? [{ text: "" } as Part] : undefined);
  if (shared?.[0] && extra.length)
    shared[0] = { ...shared[0], mediaIds: [...(shared[0].mediaIds ?? []), ...extra] };
  if (shared) out.parts = shared;
  if (campaign !== undefined && !out.targets)
    throw new UsageError('"campaign" needs the channels as "channels" or "targets"');
  if (out.targets)
    out.targets = await Promise.all(
      (out.targets as Target[]).map(async (t) => ({
        ...t,
        ...(t.parts && { parts: await parts(t.parts) }),
        ...(campaign !== undefined && {
          settings: {
            ...t.settings,
            utm: { campaign: String(campaign), ...(t.settings?.utm as object) },
          },
        }),
      })),
    );
  if (files?.cover) out.cover = { mediaId: await id(files.cover) };
  if (files?.captions)
    out.standard = { ...(out.standard as object), captions: { mediaId: await id(files.captions) } };
  return out;
}
