// Ported from the SDK's waitUntilSettled (the CLI has no runtime dependency), plus a line per
// change and the "accepted" stop for posts that are not meant to go out yet.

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
  sentParts?: { partIndex: number; kind: string; url: string | null }[];
  /** a TikTok upload waiting in the inbox: the caption to paste there, links and UTM included */
  inboxCaption?: string | null;
};
export type Post = { id: string; status: string; draftProblem?: unknown; targets: Target[] };
export type Change = {
  postId: string;
  targetId?: string;
  channelId?: string;
  status: string;
  error?: string;
  remoteUrl?: string;
  reason?: string;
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

function verdict(post: Post, o: WaitOptions): Omit<Outcome, "post"> | undefined {
  // a draft with a problem: its `mediaAsync` files could not be fetched
  if (post.status === "draft" && post.draftProblem)
    return { code: 1, note: "Its files could not be fetched: it is a draft again" };
  if (post.status === "media_pending") return undefined;
  if (post.status === "failed") return { code: 1 };
  if (o.until === "accepted") return { code: post.status === "partial" ? 1 : 0 };
  if (post.status === "pending_approval") return { code: 1, note: "It waits for approval" };
  if (post.status === "draft") return { code: 1, note: "It is a draft" };
  const open = post.targets.filter(
    (t) => OPEN.includes(t.status) || (o.inbox && t.status === "waiting_in_inbox"),
  );
  if (open.length || (!post.targets.length && post.status !== "published")) return undefined;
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
      const key = `${t.status}\0${t.pending?.reason ?? ""}`;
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
    const open = OPEN.includes(t.status);
    const key = open ? "waiting" : t.status;
    summary[key] = (summary[key] ?? 0) + 1;
    if (!open) continue;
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
  channels: { id: string; name: string; provider: string }[],
) {
  // null: a problem of the post as a whole, its own row
  const ids = [...new Set(problems.map((p) => p.channelId))];
  return ids.map((id) => {
    const mine = problems.filter((p) => p.channelId === id);
    const v = mine.find((p) => p.code === "preview")?.preview;
    const ch = channels.find((c) => c.id === id);
    const name = id === null ? "(post)" : ch ? `${ch.provider}:${ch.name}` : id;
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
