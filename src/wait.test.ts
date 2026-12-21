import { expect, test } from "vitest";
import { channelRows, previewRows } from "#/wait.ts";

test("the preview rows", () => {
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
