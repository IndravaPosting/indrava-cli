// What the CLI prints about a post: preview and list rows, issue lines, the scheduled summary.
// The waiting itself (`watchPost`, `finalSummary`) is the SDK's.
import { channelLabel, showAt, type WatchTarget as Target } from "@indrava/sdk";

type Preview = {
  parts: { kind: string; text: string; delayMinutes?: number }[];
  cover?: { atMs: number | "auto"; mediaId?: string; url?: string };
  link?: { url: string };
  firstComment?: string;
};
type Problem = { channelId: string | null; code?: string; severity?: string; preview?: Preview };

const trim = (s: string, n: number) => {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
};

/** posts preview: one row per target from a dry run's problems (`preview` entries and the rest). */
export function previewRows(
  problems: Problem[],
  channels: { id: string; name: string; provider: string; handle?: string | null }[],
) {
  // null: a problem of the post as a whole, its own row
  const ids = [...new Set(problems.map((p) => p.channelId))];
  return ids.map((id) => {
    const mine = problems.filter((p) => p.channelId === id);
    const v = mine.find((p) => p.code === "preview")?.preview;
    const ch = channels.find((c) => c.id === id);
    const name = id === null ? "(post)" : ch ? channelLabel(ch) : id;
    const comment = v?.parts.find((p) => p.kind === "comment");
    const first = v?.firstComment ?? comment?.text;
    const cover =
      v?.cover &&
      (v.cover.url ?? v.cover.mediaId ?? `${v.cover.atMs}${v.cover.atMs === "auto" ? "" : " ms"}`);
    return {
      channel: name,
      text: trim(v?.parts[0]?.text ?? "", 60),
      link: v?.link?.url ?? "",
      firstComment: first
        ? `${trim(first, 40)}${comment?.delayMinutes ? ` (+${comment.delayMinutes} min)` : ""}`
        : "",
      cover: cover ?? "",
      // what blocks first, then what is only told
      problems: mine
        .filter((p) => p.code && !["preview", "utm_applied"].includes(p.code))
        .map((p) => (p.severity ? `${p.code} (${p.severity})` : p.code))
        .join(", "),
    };
  });
}

/** A channel of a dry run's `channels[]`: what it would publish, worked out by the API. */
export type ChannelPreview = {
  channelId: string;
  provider?: string;
  name?: string;
  text?: string;
  title?: string | null;
  parts?: { kind: string; delayMinutes?: number; text: string }[];
  links?: { original?: string; tagged?: string; short?: string | null }[];
  firstComment?: string | null;
  pin?: { supported?: boolean } | null;
  warnings?: unknown[];
  errors?: unknown[];
};
const said = (p: unknown) =>
  typeof p === "string"
    ? p
    : String(
        (p as { code?: string; message?: string }).code ?? (p as { message?: string }).message,
      );

/** posts preview from `channels[]` (APIs since round 11); previewRows reads the older `problems`. */
export function channelRows(
  list: ChannelPreview[],
  channels: { id: string; name: string; provider: string; handle?: string | null }[],
) {
  return list.map((c) => {
    // the workspace's channel has the handle; the preview's own name and provider are the fallback
    const ch =
      channels.find((x) => x.id === c.channelId) ??
      (c.provider ? { name: c.name ?? "", provider: c.provider } : undefined);
    // the first part after the post: a comment, or a reply on threaded platforms
    const comment = c.parts?.find((p) => p.kind !== "post");
    const first = c.firstComment ?? comment?.text;
    return {
      channel: ch ? channelLabel(ch) : c.channelId,
      text: trim(c.text ?? c.parts?.[0]?.text ?? "", 60),
      // the first link the channel's text carries, as it goes out
      link: c.links?.[0]?.short ?? c.links?.[0]?.tagged ?? c.links?.[0]?.original ?? "",
      firstComment: first
        ? `${trim(first, 40)}${comment?.delayMinutes ? ` (+${comment.delayMinutes} min)` : ""}`
        : "",
      pin: c.pin ? (c.pin.supported ? "yes" : "not supported") : "",
      problems: [
        ...(c.errors ?? []).map((e) => `${said(e)} (error)`),
        ...(c.warnings ?? []).map((w) => `${said(w)} (warning)`),
      ].join(", "),
    };
  });
}

type Issue = { path?: (string | number | { key: string | number })[]; message?: string };
/** An API error's `data` as lines: each validation issue as `path: message`, else `key: value`. */
export function issueLines(data: unknown): string[] {
  if (!data || typeof data !== "object") return [];
  const issues = (data as { issues?: Issue[] }).issues;
  if (Array.isArray(issues))
    return issues.map((i) => {
      const path = (i.path ?? [])
        .map((p) => (typeof p === "object" ? String(p.key) : String(p)))
        .join(".");
      return path ? `${path}: ${i.message ?? "invalid"}` : (i.message ?? "invalid");
    });
  return Object.entries(data).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
}

/** posts list --table: local time (workspace zone), headline (first line), channel count, id. */
export function listTable(
  list: {
    id: string;
    scheduledAt: string | null;
    parts: { text: string }[];
    targets?: unknown[];
  }[],
  zone: string,
) {
  const rows = list.map((p) => [
    p.scheduledAt ? showAt(p.scheduledAt, zone).replace(/ \(.*\)$/, "") : "-",
    (p.parts[0]?.text ?? "").split("\n")[0]?.trim().slice(0, 60) || "-",
    String(p.targets?.length ?? 0),
    p.id,
  ]);
  return [["time", "headline", "channels", "id"], ...rows].map((r) => r.join("\t"));
}

/** --wait on a scheduled post: TikTok targets bound for the inbox, then one summary line. */
export function scheduledLines(
  post: { id: string; scheduledAt?: string | null; targets: Target[] },
  zone: string,
): string[] {
  if (!post.scheduledAt) return [];
  const at = showAt(post.scheduledAt, zone);
  const inbox = post.targets.flatMap((t) =>
    t.status === "pending" && t.settings?.mode === "Send to my TikTok inbox"
      ? [`TikTok (${t.channelId}): lands in your TikTok inbox at ${at}; finish it in the app`]
      : [],
  );
  const n = post.targets.length;
  return [...inbox, `Post ${post.id}: ${at}, ${n} ${n === 1 ? "channel" : "channels"}`];
}
