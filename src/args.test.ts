import { expect, test } from "vitest";
import { parse, UsageError } from "./args.ts";

const p = (line: string) => parse(line.split(" ").filter(Boolean));

test("commands and their options", () => {
  expect(p("")).toMatchObject({ name: "help" });
  expect(p("posts list --help")).toMatchObject({ name: "help" });
  expect(p("login")).toEqual({ name: "login", key: false, json: false });
  expect(p("login --key --api-url https://api.example.com")).toEqual({
    name: "login",
    key: true,
    json: false,
    apiUrl: "https://api.example.com",
  });
  expect(p("commands")).toEqual({ name: "commands", json: false });
  expect(p("media upload a.png")).toEqual({ name: "media upload", file: "a.png", json: false });
  expect(p("analytics overview --from 2027-01-01 --to 2027-02-01")).toEqual({
    name: "analytics overview",
    from: "2027-01-01T00:00:00.000Z",
    to: "2027-02-01T00:00:00.000Z",
    json: false,
  });
  expect(p("posts list --status draft --status failed --limit 20")).toEqual({
    name: "posts list",
    status: ["draft", "failed"],
    limit: 20,
    json: false,
  });
});

test("every API operation is a command: words name it, then fill the address, flags are the input", () => {
  const call = (id: string, input: object = {}, more: object = {}) => ({
    name: "call",
    id,
    input,
    json: false,
    ...more,
  });
  expect(p("channels list --json")).toEqual(call("channels.list", {}, { json: true }));
  expect(p("slots preview --count 3")).toEqual(call("slots.preview", { count: "3" }));
  expect(p("posts retry abc")).toEqual(call("posts.retry", { id: "abc" }));
  // camelCase names are typed with dashes
  expect(p("media import-url --url https://example.com/a.png")).toEqual(
    call("media.importUrl", { url: "https://example.com/a.png" }),
  );
  expect(p("channel-sets save --name Launch --channel-ids c1 --channel-ids c2")).toEqual(
    call("channelSets.save", { name: "Launch", channelIds: ["c1", "c2"] }),
  );
  // a body field keeps its JSON type; --data is left for the caller to read
  expect(p("media remove m1 --force true --api-url=http://x")).toEqual(
    call("media.remove", { id: "m1", force: true }, { apiUrl: "http://x" }),
  );
  expect(p("feeds save --data @feed.json")).toEqual(call("feeds.save", {}, { data: "@feed.json" }));
  // friendlier names
  expect(p("whoami")).toEqual(call("info.me"));
  expect(p("posts delete p1")).toEqual(call("posts.remove", { id: "p1" }));
  expect(p("posts enqueue p1")).toEqual(call("slots.enqueue", { postId: "p1" }));
  expect(p("posts submit p1")).toEqual(call("approvals.submit", { postId: "p1" }));
});

test("create, schedule and publish are one save with a different action", () => {
  expect(parse(["posts", "create", "--text", "hello world"])).toEqual({
    name: "posts save",
    action: "draft",
    text: ["hello world"],
    channels: [],
    media: [],
    json: false,
  });
  expect(p("posts publish --text one --text two --channel c1 --channel c2")).toMatchObject({
    action: "now",
    text: ["one", "two"],
    channels: ["c1", "c2"],
  });
  // --at is normalised to UTC
  expect(p("posts schedule --text hi --channel c1 --at 2027-01-31T10:00:00+01:00")).toMatchObject({
    action: "schedule",
    at: "2027-01-31T09:00:00.000Z",
  });
});

test("bad usage is a UsageError, never a half-understood command", () => {
  for (const line of [
    "nope",
    "posts",
    "posts retry",
    "posts retry a b",
    "posts create",
    "posts publish --text hi",
    "posts schedule --text hi --channel c1",
    "posts schedule --text hi --channel c1 --at tomorrow",
    "posts publish --text hi --channel c1 --at 2027-01-01",
    "posts list --limit 0",
    "posts list --limit ten",
    "channels list extra",
    "posts delete",
    "media upload",
    "analytics overview --from 2027-01-01",
    "channels list --unknown",
    "posts list --status",
    "tags list --name",
    "posts get",
    "media remove m1 force",
  ])
    expect(() => p(line), line).toThrow(UsageError);
});

test("webhooks, usage and posts import", () => {
  expect(p("webhooks list")).toMatchObject({ name: "call", id: "webhooks.list" });
  expect(p("webhooks rotate-secret we_1")).toMatchObject({
    id: "webhooks.rotateSecret",
    input: { id: "we_1" },
  });
  expect(p("webhooks redeliver we_1 wd_9")).toMatchObject({
    id: "webhooks.redeliver",
    input: { id: "we_1", deliveryId: "wd_9" },
  });
  expect(
    p('webhooks create --name CRM --url https://x.example/h --events ["post.failed"]'),
  ).toMatchObject({
    id: "webhooks.create",
    input: { name: "CRM", url: "https://x.example/h", events: ["post.failed"] },
  });
  expect(p("usage")).toMatchObject({ name: "call", id: "usage.get" });
  expect(p("posts import plan.csv --mode draft --dry-run")).toEqual({
    name: "posts import",
    file: "plan.csv",
    mode: "draft",
    dryRun: true,
    json: false,
  });
  expect(() => p("posts import")).toThrow(UsageError);
});
