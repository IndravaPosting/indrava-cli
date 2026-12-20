// Ported from the SDK's waitUntilSettled (the CLI has no runtime dependency), plus a line per
// change and the "accepted" stop for posts that are not meant to go out yet.

import { channelLabel } from "#/prepare.ts";
import { showAt } from "#/when.ts";
export type Target = {
  id: string;
  channelId: string;
  status: string;
  error?: string | null;
  remoteUrl?: string | null;
  provider?: string;
  /** why an unsettled channel waits (a quota, a rate limit) and when it tries again */
  pending?: { reason: string; since?: string; retryAt?: string; resetsAt?: string } | null;
  /** what each part sent and became: [0] the post, then its first comment or replies */
  /** a published target may still have later parts to send (API from 2026-12-20) */
  delivery?: { partsTotal: number; partsSent: number; done: boolean };
  sentParts?: { partIndex: number; kind: string; url: string | null }[];
  /** a TikTok upload waiting in the inbox: the caption to paste there, links and UTM included */
  inboxCaption?: string | null;
  settings?: Record<string, unknown>;
};
export type Post = {
  id: string;
  status: string;
  scheduledAt?: string | null;
  draftProblem?: unknown;
  targets: Target[];
};
export type Change = {
  postId: string;
  targetId?: string;
  channelId?: string;
  status: string;
  error?: string;
  remoteUrl?: string;
  reason?: string;
  partsSent?: number;
  partsTotal?: number;
};
export type WaitOptions = {
  /** settled: every channel is done; accepted: the post was taken (scheduled, a draft, awaiting approval) */
  until: "settled" | "accepted";
  /** keep waiting while a channel waits in the platform's inbox */
  inbox: boolean;
  /** seconds */
  timeout: number;
  /** first pause in ms, growing to 10 s */
  interval?: number;
};
/** 0 every channel published (or the post accepted), 1 something failed, 2 timed out. */
export type Outcome = {
  post: Post;
  code: 0 | 1 | 2;
  note?: string;
  /** on timeout: targets per status ("waiting" for the unsettled), and why each unsettled one waits */
  summary?: Record<string, number>;
  waiting?: { channelId: string; provider?: string; reason?: string; retryAt?: string }[];
};

const OPEN = ["pending", "publishing"];

/** Not finished: it has not published, or it has and later parts are still to go out. */
const open = (t: Target) =>
  OPEN.includes(t.status) || (t.status === "published" && t.delivery?.done === false);

function verdict(post: Post, o: WaitOptions): Omit<Outcome, "post"> | undefined {
  // a draft with a problem: its `mediaAsync` files could not be fetched
  if (post.status === "draft" && post.draftProblem)
    return { code: 1, note: "Its files could not be fetched: it is a draft again" };
  if (post.status === "media_pending") return undefined;
  if (post.status === "failed") return { code: 1 };
  if (o.until === "accepted") return { code: post.status === "partial" ? 1 : 0 };
  if (post.status === "pending_approval") return { code: 1, note: "It waits for approval" };
  if (post.status === "draft") return { code: 1, note: "It is a draft" };
  const left = post.targets.filter((t) => open(t) || (o.inbox && t.status === "waiting_in_inbox"));
  if (left.length || (!post.targets.length && post.status !== "published")) return undefined;
  const failed = post.targets.some((t) => t.status === "failed");
  const inbox = post.targets.some((t) => t.status === "waiting_in_inbox");
  return {
    code: failed ? 1 : 0,
    ...(inbox && {
      note: "Waiting in the platform's inbox: finish it there (--wait-inbox keeps waiting)",
    }),
  };
}

/** Polls `get` until the post settles, calling `emit` for each status that changed. */
export async function watch(
  get: () => Promise<Post>,
  o: WaitOptions,
  emit: (c: Change) => void,
): Promise<Outcome> {
  const until = Date.now() + o.timeout * 1000;
  const seen = new Map<string, string>();
  for (let wait = o.interval ?? 2000; ; wait = Math.min(wait * 1.5, 10_000)) {
    const post = await get();
    if (seen.get("") !== post.status) emit({ postId: post.id, status: post.status });
    seen.set("", post.status);
    for (const t of post.targets) {
      // a line only when the status or the reason it waits changes, not every poll
      const many = (t.delivery?.partsTotal ?? 1) > 1 ? t.delivery : undefined;
      const key = `${t.status}\0${t.pending?.reason ?? ""}\0${many?.partsSent ?? ""}`;
      if (seen.get(t.id) === key) continue;
      seen.set(t.id, key);
      emit({
        postId: post.id,
        targetId: t.id,
        channelId: t.channelId,
        status: t.status,
        ...(t.error && { error: t.error }),
        ...(t.remoteUrl && { remoteUrl: t.remoteUrl }),
        ...(t.pending?.reason && { reason: t.pending.reason }),
        ...(many && { partsSent: many.partsSent, partsTotal: many.partsTotal }),
      });
    }
    const done = verdict(post, o);
    if (done) return { post, ...done };
    if (Date.now() + wait > until) return timedOut(post, o.timeout);
    await new Promise((r) => setTimeout(r, wait));
  }
}

/** `Timed out after 840 s: 7 published, 1 waiting (youtube: quota, retry 08:00Z)` */
export function timedOut(post: Post, timeout: number): Outcome {
  const summary: Record<string, number> = {};
  const waiting: NonNullable<Outcome["waiting"]> = [];
  for (const t of post.targets) {
    const left = open(t);
    const key = left ? "waiting" : t.status;
    summary[key] = (summary[key] ?? 0) + 1;
    if (!left) continue;
    const retryAt = t.pending?.retryAt ?? t.pending?.resetsAt;
    waiting.push({
      channelId: t.channelId,
      ...(t.provider && { provider: t.provider }),
      ...(t.pending?.reason && { reason: t.pending.reason }),
      ...(retryAt && { retryAt }),
    });
  }
  const why = waiting.map((w) => {
    const time = w.retryAt && `retry ${new Date(w.retryAt).toISOString().slice(11, 16)}Z`;
    return `${w.provider ?? w.channelId}: ${[w.reason ?? "pending", time].filter(Boolean).join(", ")}`;
  });
  const counts = Object.entries(summary).map(([k, n]) => `${n} ${k}`);
  const head = `Timed out after ${timeout} s`;
  return {
    post,
    code: 2,
    note: `${head}${counts.length ? `: ${counts.join(", ")}` : ""}${why.length ? ` (${why.join("; ")})` : ""}`,
    summary,
    waiting,
  };
}

type ShortLink = { channelId: string | null; url: string; shortUrl?: string };

/** --wait --json: per target where it went, its first comment, its inbox caption and short links. */
export function finalSummary(post: Post, links: ShortLink[]) {
  return post.targets.map((t) => ({
    channelId: t.channelId,
    status: t.status,
    remoteUrl: t.remoteUrl ?? null,
    ...(t.delivery && { partsSent: t.delivery.partsSent, partsTotal: t.delivery.partsTotal }),
    firstCommentUrl: t.sentParts?.find((p) => p.partIndex === 1)?.url ?? null,
    inboxCaption: t.inboxCaption ?? null,
    shortLinks: links
      .filter((l) => l.channelId === t.channelId)
      .map((l) => ({ url: l.url, short: l.shortUrl ?? null })),
  }));
}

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
