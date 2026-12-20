import { expect, test, vi } from "vitest";
import { channelRows, finalSummary, type Post, previewRows, timedOut, watch } from "#/wait.ts";

const post = (status: string, ...targets: string[]): Post => ({
  id: "p1",
  status,
  targets: targets.map((s, i) => ({ id: `t${i}`, channelId: `c${i}`, status: s })),
});
// fetch mocked: each poll answers the next post
const answers = (...posts: Post[]) => {
  const fetch = vi.fn<() => Promise<Post>>();
  for (const p of posts) fetch.mockResolvedValueOnce(p);
  fetch.mockResolvedValue(posts.at(-1) as Post);
  return fetch;
};
const run = (get: () => Promise<Post>, o: Partial<Parameters<typeof watch>[1]> = {}) => {
  const lines: string[] = [];
  return watch(get, { until: "settled", inbox: false, timeout: 5, interval: 1, ...o }, (c) =>
    lines.push(`${c.channelId ?? "post"} ${c.status}`),
  ).then((r) => ({ ...r, lines }));
};

test("0 when every channel published, a line per change", async () => {
  const r = await run(
    answers(
      post("publishing", "pending", "pending"),
      post("publishing", "published", "publishing"),
      post("published", "published", "published"),
    ),
  );
  expect(r.code).toBe(0);
  expect(r.lines).toEqual([
    "post publishing",
    "c0 pending",
    "c1 pending",
    "c0 published",
    "c1 publishing",
    "post published",
    "c1 published",
  ]);
});

test("1 when a channel failed, or the post went back to draft", async () => {
  expect((await run(answers(post("partial", "published", "failed")))).code).toBe(1);
  const draft = { ...post("draft"), draftProblem: { code: "x" } };
  expect((await run(answers(draft))).code).toBe(1);
});

test("waiting_in_inbox is done with a note, unless --wait-inbox", async () => {
  const inbox = post("published", "waiting_in_inbox");
  const r = await run(answers(inbox));
  expect(r).toMatchObject({ code: 0, note: expect.stringContaining("--wait-inbox") });
  expect((await run(answers(inbox), { inbox: true, timeout: 0 })).code).toBe(2);
});

test("2 on timeout; accepted stops once the post is scheduled", async () => {
  expect((await run(answers(post("publishing", "publishing")), { timeout: 0 })).code).toBe(2);
  const get = answers(post("media_pending", "pending"), post("scheduled", "pending"));
  expect((await run(get, { until: "accepted" })).code).toBe(0);
  expect(get).toHaveBeenCalledTimes(2);
});

test("a line only when status or pending reason changes; timeout sums up what waits", async () => {
  const p = (reason?: string): Post => ({
    id: "p1",
    status: "publishing",
    targets: [
      { id: "t0", channelId: "c0", status: "published" },
      {
        id: "t1",
        channelId: "c1",
        provider: "youtube",
        status: "pending",
        ...(reason && { pending: { reason, retryAt: "2027-01-01T08:00:00Z" } }),
      },
    ],
  });
  const r = await run(answers(p(), p(), p("quota"), p("quota")), { timeout: 0.05 });
  expect(r.lines).toEqual(["post publishing", "c0 published", "c1 pending", "c1 pending"]);
  expect(r.code).toBe(2);
  expect(timedOut(p("quota"), 840)).toMatchObject({
    note: "Timed out after 840 s: 1 published, 1 waiting (youtube: quota, retry 08:00Z)",
    summary: { published: 1, waiting: 1 },
    waiting: [{ channelId: "c1", provider: "youtube", reason: "quota" }],
  });
});

test("the final summary and the preview rows", () => {
  const post = {
    id: "p1",
    status: "published",
    targets: [
      {
        id: "t1",
        channelId: "c1",
        status: "waiting_in_inbox",
        remoteUrl: null,
        inboxCaption: "Hi https://l.ink/a",
        sentParts: [
          { partIndex: 0, kind: "post", url: "https://x/1" },
          { partIndex: 1, kind: "comment", url: "https://x/2" },
        ],
      },
    ],
  };
  expect(
    finalSummary(post, [{ channelId: "c1", url: "https://shop", shortUrl: "https://l.ink/a" }]),
  ).toEqual([
    {
      channelId: "c1",
      status: "waiting_in_inbox",
      remoteUrl: null,
      firstCommentUrl: "https://x/2",
      inboxCaption: "Hi https://l.ink/a",
      shortLinks: [{ url: "https://shop", short: "https://l.ink/a" }],
    },
  ]);
  const rows = previewRows(
    [
      {
        channelId: "c1",
        code: "preview",
        severity: "info",
        preview: {
          parts: [
            { kind: "post", text: "Hello\nworld" },
            { kind: "comment", text: "link below", delayMinutes: 2 },
          ],
          cover: { atMs: 1500 },
          link: { url: "https://shop" },
        },
      },
      { channelId: "c1", code: "too_long" },
      { channelId: null, code: "plan_limit" },
    ],
    [{ id: "c1", name: "Crossly", provider: "instagram" }],
  );
  expect(rows).toEqual([
    {
      channel: "instagram Crossly",
      text: "Hello world",
      link: "https://shop",
      firstComment: "link below (+2 min)",
      cover: "1500 ms",
      problems: "too_long",
    },
    { channel: "(post)", text: "", link: "", firstComment: "", cover: "", problems: "plan_limit" },
  ]);
});

test("preview rows from channels[]: short link first, comment delay, pin, problems", () => {
  const rows = channelRows(
    [
      {
        channelId: "c1",
        text: "Hello",
        parts: [
          { kind: "post", text: "Hello" },
          { kind: "comment", text: "Start free", delayMinutes: 3 },
        ],
        links: [
          { original: "https://a.b/", tagged: "https://a.b/?utm_source=x", short: "s.io/l/1" },
        ],
        pin: { supported: false },
        warnings: [{ code: "pin_unsupported" }],
        errors: ["too_long"],
      },
    ],
    [{ id: "c1", name: "Main", provider: "x" }],
  );
  expect(rows).toEqual([
    {
      channel: "x Main",
      text: "Hello",
      link: "s.io/l/1",
      firstComment: "Start free (+3 min)",
      pin: "not supported",
      problems: "too_long (error), pin_unsupported (warning)",
    },
  ]);
});

test("--wait on a scheduled post ends with one summary line, after any TikTok inbox note", async () => {
  const { scheduledLines } = await import("#/wait.ts");
  const lines = scheduledLines(
    {
      id: "p1",
      scheduledAt: "2026-12-13T01:00:00Z",
      targets: [
        {
          id: "t1",
          channelId: "c1",
          status: "pending",
          settings: { mode: "Send to my TikTok inbox" },
        },
        { id: "t2", channelId: "c2", status: "pending" },
      ],
    },
    "America/New_York",
  );
  expect(lines).toEqual([
    "TikTok (c1): lands in your TikTok inbox at 2026-12-12 20:00 EST (2026-12-13 01:00Z); finish it in the app",
    "Post p1: 2026-12-12 20:00 EST (2026-12-13 01:00Z), 2 channels",
  ]);
});

test("posts list --table: local time, first line, channel count, id", async () => {
  const { listTable } = await import("#/wait.ts");
  expect(
    listTable(
      [
        {
          id: "p1",
          scheduledAt: "2026-12-13T01:00:00Z",
          parts: [{ text: "Hello\nmore" }],
          targets: [{}, {}],
        },
      ],
      "America/New_York",
    ),
  ).toEqual(["time\theadline\tchannels\tid", "2026-12-12 20:00 EST\tHello\t2\tp1"]);
});

test("a published post with parts still to go out is not done", async () => {
  const { watch } = await import("#/wait.ts");
  const at = (partsSent: number) => ({
    id: "p1",
    status: "published",
    targets: [
      {
        id: "t1",
        channelId: "c1",
        status: "published",
        delivery: { partsTotal: 4, partsSent, done: partsSent === 4 },
      },
    ],
  });
  const answers = [at(1), at(1), at(4)];
  const seen: unknown[] = [];
  const out = await watch(
    async () => answers.shift() ?? at(4),
    { until: "settled", inbox: false, timeout: 5, interval: 1 },
    (c) => c.targetId && seen.push(c.partsSent),
  );
  expect(out.code).toBe(0);
  expect(answers).toHaveLength(0);
  expect(seen).toEqual([1, 4]);
});
