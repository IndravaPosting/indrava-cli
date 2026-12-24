import { expect, test } from "vitest";
import { parse, UsageError } from "#/args.ts";
import { captions } from "#/posts-caption.ts";

const TIKTOK = "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const X = "22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const channels = [
  { id: TIKTOK, provider: "tiktok", handle: "@crossly" },
  { id: X, provider: "x", name: "Crossly" },
];
const post = {
  parts: [{ text: "Shared text" }, { text: "a follow-up" }],
  targets: [
    { channelId: TIKTOK, status: "waiting_in_inbox", inboxCaption: "As sent https://l.ink/a" },
    { channelId: X, status: "published", parts: [{ text: "Its own text" }] },
  ],
};

test("posts caption: the words and the channels they keep", () => {
  expect(parse(["posts", "caption", "0401e9a6", "--channel", "tiktok", "--json"])).toEqual({
    name: "posts caption",
    id: "0401e9a6",
    channels: ["tiktok"],
    json: true,
  });
  expect(() => parse(["posts", "caption"])).toThrow(UsageError);
});

test("the caption is what went to the inbox, else the channel's own first part, else the post's", () => {
  expect(captions(post, channels, []).map((c) => c.caption)).toEqual([
    "As sent https://l.ink/a",
    "Its own text",
  ]);
  expect(captions(post, channels, ["tiktok"])).toMatchObject([{ channelId: TIKTOK }]);
  expect(captions(post, channels, ["crossly"])).toHaveLength(2);
  expect(captions(post, channels, ["22222222"])).toMatchObject([{ caption: "Its own text" }]);
  expect(
    captions({ ...post, targets: [{ channelId: TIKTOK, status: "pending" }] }, channels, []),
  ).toMatchObject([{ caption: "Shared text" }]);
  expect(() => captions(post, channels, ["youtube"])).toThrow('no channel "youtube"');
});
