import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { UsageError } from "#/args.ts";
import { match, needsConfirm, prepare } from "#/prepare.ts";

const A = "11111111-1111-1111-1111-111111111111";
const channels = [
  { id: "c1", name: "Crossly", provider: "instagram", handle: "crosslycommerce" },
  { id: "c2", name: "Crossly", provider: "tiktok", handle: "crossly" },
  { id: "c3", name: "Shop", provider: "x", handle: null },
];
const sets = [{ id: "s1", name: "Launch", channelIds: ["c1", "c3"] }];

test("a word names one channel, a set or all; several matches is a usage error", () => {
  expect(match("instagram", channels, sets)).toEqual(["c1"]);
  expect(match("@CrosslyCommerce", channels, sets)).toEqual(["c1"]);
  expect(match("shop", channels, sets)).toEqual(["c3"]);
  expect(match("launch", channels, sets)).toEqual(["c1", "c3"]);
  expect(match("all", channels, sets)).toEqual(["c1", "c2", "c3"]);
  expect(() => match("Crossly", channels, sets)).toThrow(/matches 2 channels[\s\S]*c1[\s\S]*c2/);
  expect(() => match("nope", channels, sets)).toThrow(UsageError);
});

test("ids alone need no lookup", async () => {
  const get = vi.fn();
  expect(await prepare({ targets: [{ channelId: A }] }, get)).toEqual({
    targets: [{ channelId: A }],
    includeBroadcast: true,
  });
  expect(get).not.toHaveBeenCalled();
});

test("channels, local media, cover, captions and campaign become the API's body", async () => {
  const file = join(tmpdir(), `indrava-prepare-${process.pid}.jpg`);
  writeFileSync(file, "x");
  const get = vi.fn(async (path: string) => (path === "/sets" ? sets : channels)) as never;
  const upload = vi.fn(async () => "m_up");
  const body = await prepare(
    {
      parts: [{ text: "hi", mediaIds: ["m_old"] }],
      channels: ["launch", "tiktok"],
      targets: [{ channelId: "c1", settings: { utm: { campaign: "own" } } }],
      media: { video: file, cover: "m_cover", captions: file },
      campaign: "spring",
    },
    get,
    upload,
  );
  expect(body).toEqual({
    includeBroadcast: true,
    // "launch" is a set: its blocked channels are left out instead of failing the post
    skipBlocked: true,
    // and the set by name, so the API names its channels this key may not use
    channels: ["launch"],
    parts: [{ text: "hi", mediaIds: ["m_old", "m_up"] }],
    targets: [
      { channelId: "c1", settings: { utm: { campaign: "own" } } },
      { channelId: "c3", settings: { utm: { campaign: "spring" } } },
      { channelId: "c2", settings: { utm: { campaign: "spring" } } },
    ],
    cover: { mediaId: "m_cover" },
    standard: { captions: { mediaId: "m_up" } },
  });
  expect(upload).toHaveBeenCalledTimes(2);
  rmSync(file);
});

test("an exact name wins over a platform id, and the resolution is recorded", async () => {
  const list = [...channels, { id: "c4", name: "TikTok", provider: "instagram", handle: null }];
  expect(match("tiktok", list, sets)).toEqual(["c4"]);
  const resolved = new Map<string, string[]>();
  const get = vi.fn(async (path: string) => (path === "/sets" ? sets : list)) as never;
  await prepare({ channels: ["launch"] }, get, undefined, resolved);
  expect(resolved.get("launch")).toEqual(["instagram @crosslycommerce (c1)", "x Shop (c3)"]);
});

test("all leaves partner broadcasts out; a big or all-channel send needs a yes", () => {
  const list = [...channels, { id: "b1", name: "Partners", provider: "discord-broadcast" }];
  expect(match("all", list, sets)).toEqual(["c1", "c2", "c3"]);
  expect(match("all+broadcast", list, sets)).toEqual(["c1", "c2", "c3", "b1"]);
  expect(needsConfirm(["c1", "c2"], list, new Map())).toBeUndefined();
  expect(needsConfirm(["c1"], list, new Map([["all", []]]))).toEqual([
    "instagram @crosslycommerce (c1)",
  ]);
  expect(needsConfirm(["c1", "c2", "c3", "b1", "x5", "x6"], list, new Map())).toHaveLength(6);
});

test('"all" alone never confirms partner channels', async () => {
  const get = vi.fn(async (path: string) =>
    path.startsWith("/channels")
      ? [
          { id: "c1", provider: "x", name: "X", status: "active" },
          { id: "p1", provider: "discord-broadcast", name: "P", status: "active", broadcast: true },
        ]
      : [],
  );
  const body = await prepare({ channels: "all" }, get as never);
  expect(body.targets).toEqual([{ channelId: "c1" }]);
  expect(body.includeBroadcast).toBeUndefined();
});

test("a top-level text becomes the first part, and media joins it", async () => {
  const out = await prepare({ text: "Hello", media: "m1" }, vi.fn() as never);
  expect(out.parts).toEqual([{ text: "Hello", mediaIds: ["m1"] }]);
  await expect(prepare({ text: "a", parts: [{ text: "b" }] }, vi.fn() as never)).rejects.toThrow(
    "not both",
  );
});
