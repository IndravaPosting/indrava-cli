import { expect, test, vi } from "vitest";
import { type Post, timedOut, watch } from "#/wait.ts";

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
