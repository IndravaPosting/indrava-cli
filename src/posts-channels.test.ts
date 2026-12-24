import { expect, test } from "vitest";
import { parse } from "#/args.ts";

test("posts add-channel takes the post, then channels, as words or a list", () => {
  expect(parse(["posts", "add-channel", "p1", "mastodon", "c1,c2", "--dry-run"])).toMatchObject({
    name: "posts channels",
    verb: "add-channel",
    id: "p1",
    channels: ["mastodon", "c1", "c2"],
    dryRun: true,
    allowDuplicate: false,
  });
});

test("posts backfill names its channels with --channel and goes out now or at a time", () => {
  const now = parse(["posts", "backfill", "p1", "--channel", "mastodon", "bluesky", "--at", "now"]);
  expect(now).toMatchObject({ verb: "backfill", id: "p1", channels: ["mastodon", "bluesky"] });
  expect(now).not.toHaveProperty("at");
  expect(
    parse(["posts", "backfill", "p1", "--channel", "m", "--at", "2026-12-30 20:00"]),
  ).toMatchObject({ at: "2026-12-30 20:00" });
  expect(() => parse(["posts", "backfill", "p1", "--channel", "m", "--at", "tomorrow"])).toThrow(
    "--at is not a time",
  );
  expect(() => parse(["posts", "add-channel", "p1", "m", "--at", "now"])).toThrow(
    "goes with posts backfill",
  );
});

test("a channel command without its post or channels is a usage error", () => {
  expect(() => parse(["posts", "remove-channel", "p1"])).toThrow("Usage:");
  expect(() => parse(["posts", "retry-left-out"])).toThrow("Usage:");
  expect(() => parse(["posts", "retry-left-out", "p1", "c1"])).toThrow("Usage:");
  // only adding sends something a duplicate guard looks at
  expect(() => parse(["posts", "retry-left-out", "p1", "--allow-duplicate"])).toThrow("Usage:");
  expect(parse(["posts", "backfill", "p1", "--channel", "c1", "--allow-duplicate"])).toMatchObject({
    verb: "backfill",
    allowDuplicate: true,
  });
});
