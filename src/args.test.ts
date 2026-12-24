import { expect, test } from "vitest";
import { parse, saveBody, UsageError } from "#/args.ts";
import type { CampaignCmd } from "#/campaign-args.ts";
import { helpFor } from "#/help.ts";

const p = (line: string) => parse(line.split(" ").filter(Boolean));
const pc = (line: string) => p(line) as CampaignCmd;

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
  expect(p("media upload a.png")).toEqual({
    name: "media upload",
    file: "a.png",
    cache: false,
    json: false,
  });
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
  expect(p("posts enqueue p1 --skip-blocked")).toEqual(
    call("slots.enqueue", { postId: "p1", skipBlocked: true }),
  );
  expect(
    p("slots set --channel crossly-shorts,c9 --at 20:00 --days daily --timezone America/New_York"),
  ).toEqual(
    call("slots.setMany", {
      channels: ["crossly-shorts", "c9"],
      at: "20:00",
      days: "daily",
      timezone: "America/New_York",
    }),
  );
  expect(p("queue set-zone --channel shorts --timezone UTC")).toEqual(
    call("slots.setMany", { channels: ["shorts"], timezone: "UTC" }),
  );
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

test("short names, -f, --client, --dry-run and connect", () => {
  expect(p("channels show ch_1")).toMatchObject({ id: "channels.get", input: { id: "ch_1" } });
  expect(p("channels defaults ch_1 --set forum=f_1 --set nsfw=true")).toMatchObject({
    id: "channels.rename",
    input: { id: "ch_1", defaults: { forum: "f_1", nsfw: true } },
    mergeDefaults: true,
  });
  expect(p("channels options ch_1 forum --company biz_1")).toMatchObject({
    id: "channels.fieldOptionsQuery",
    input: { channelId: "ch_1", field: "forum", settings: { company: "biz_1" } },
  });
  expect(p("clients assign --client Crossly --channels a,b --dry-run")).toMatchObject({
    id: "clients.assign",
    input: { channelIds: ["a", "b"], dryRun: true },
    clientName: "Crossly",
  });
  expect(p("posts create -f post.json --dry-run")).toMatchObject({
    name: "posts save",
    action: "draft",
    data: "@post.json",
    dryRun: true,
  });
  expect(p("posts approve p_1")).toMatchObject({
    id: "approvals.decide",
    input: { postId: "p_1", decision: "approved" },
  });
  expect(p("broadcasts send-test --group g_1 -f m.json")).toMatchObject({
    id: "broadcasts.sendTest",
    input: { groupId: "g_1" },
    data: "@m.json",
  });
  expect(p("campaigns results c_1")).toMatchObject({
    id: "broadcasts.campaigns.history",
    input: { campaignId: "c_1" },
  });
  expect(p("connect whop --client Crossly --expires 7d")).toEqual({
    name: "connect",
    provider: "whop",
    clientName: "Crossly",
    expiresIn: 604_800,
    json: false,
  });
  expect(() => p("connect")).toThrow(UsageError);
  expect(() => p("connect x --expires soon")).toThrow(UsageError);
});

test("posts create|schedule|publish take --data, with the flags over it", () => {
  const file = {
    parts: [{ text: "from file" }, { text: "two" }],
    targets: [{ channelId: "f" }],
    tagIds: ["t"],
  };
  const body = (line: string) => saveBody(p(line) as never, () => structuredClone(file));
  expect(p("posts schedule --data @post.json")).toMatchObject({
    name: "posts save",
    action: "schedule",
    data: "@post.json",
  });
  expect(p("posts publish --data -")).toMatchObject({ action: "now", data: "-" });
  expect(body("posts publish --data @p.json")).toEqual({ ...file, action: "now" });
  expect(
    body("posts schedule -f p.json --channel c1 --media m1 --at 2027-01-01T00:00:00Z"),
  ).toEqual({
    parts: [{ text: "from file", mediaIds: ["m1"] }, { text: "two" }],
    targets: [{ channelId: "c1" }],
    tagIds: ["t"],
    action: "schedule",
    scheduledAt: "2027-01-01T00:00:00.000Z",
  });
  expect(body("posts create --data @p.json --text new").parts).toEqual([{ text: "new" }]);
  // an action in the file must match the command, never be overridden
  const withAction = (action: string, line: string) =>
    saveBody(p(line) as never, () => ({ ...file, action }));
  expect(withAction("now", "posts publish --data @p.json").action).toBe("now");
  expect(() => withAction("now", "posts create --data @p.json")).toThrow(
    'action "now" in --data conflicts with `posts create` (draft); use `posts publish`',
  );
  expect(() => withAction("draft", "posts schedule --data @p.json")).toThrow(/use `posts create`/);
  expect(() => withAction("queue", "posts publish --data @p.json")).toThrow(/use `posts save`/);
  // a dry run in the file previews its own action with any command
  expect(
    saveBody(p("posts create --data @p.json") as never, () => ({
      ...file,
      action: "now",
      dryRun: true,
    })),
  ).toMatchObject({ action: "now", dryRun: true });
  // a command that takes no --data says which one does
  expect(() => p("posts import a.csv --data x")).toThrow(/bulk import/);
});

test("--wait, --wait-inbox, --timeout and posts watch", () => {
  expect(p("posts publish --text hi --channel c --wait --timeout 2m")).toMatchObject({
    wait: { inbox: false, timeout: 120 },
  });
  expect(p("posts retry p1 --wait-inbox")).toMatchObject({
    id: "posts.retry",
    wait: { inbox: true, timeout: 600 },
  });
  expect(p("posts save --data @p.json --wait")).toMatchObject({
    id: "posts.save",
    wait: { timeout: 600 },
  });
  expect(p("posts watch p1 --timeout 30")).toEqual({
    name: "posts watch",
    id: "p1",
    wait: { inbox: false, timeout: 30 },
    json: false,
  });
  expect(() => p("posts list --wait")).toThrow(/posts watch/);
  expect(() => p("posts get p1 --wait")).toThrow(/posts watch/);
  expect(() => p("posts watch")).toThrow(UsageError);
});

test("--help after a command shows that command's help", () => {
  expect(parse(["media", "upload", "--help"])).toMatchObject({
    name: "help",
    topic: "media upload",
  });
  const help = helpFor("media upload") ?? "";
  expect(help).toContain("media upload <file>");
  expect(help).toContain("--api-url");
  expect(helpFor("no-such-thing")).toBeUndefined();
  expect(helpFor("analytics post")).toContain("GET /analytics/posts/{id}");
});

test("posts preview is a publish dry run on the server; media upload takes --cache", () => {
  expect(p("posts preview --text hi --channel instagram --table")).toMatchObject({
    name: "posts save",
    action: "now",
    preview: true,
    channels: ["instagram"],
  });
  expect(p("media upload a.mp4 --cache")).toMatchObject({ name: "media upload", cache: true });
  expect(() => p("posts preview --text hi --channel c1 --wait")).toThrow();
});

test("links domain setup and dns: aliases, platform names, --write, token or Domain Connect", () => {
  expect(p("links domains setup acme.com --platform cloudflare-worker --write w.js")).toMatchObject(
    {
      name: "call",
      id: "links.domainSetup",
      input: { host: "acme.com", platform: "cloudflare" },
      write: "w.js",
    },
  );
  expect(p("links domain setup acme.com --platform next")).toMatchObject({
    input: { platform: "nextjs" },
  });
  expect(p("links domain dns go.acme.com --cloudflare-token abc")).toMatchObject({
    id: "linkDns.cloudflare",
    input: { host: "go.acme.com", apiToken: "abc" },
  });
  expect(p("links domains dns go.acme.com")).toMatchObject({
    id: "linkDns.domainConnect",
    input: { host: "go.acme.com" },
  });
});

test("announcements list|add|update|remove|test|render wrap the published routes", () => {
  expect(p("announcements list")).toMatchObject({ name: "call", id: "postAnnouncements.list" });
  expect(
    p("announcements add --type discord --url https://discord.com/api/webhooks/1/t --name socials"),
  ).toMatchObject({
    id: "postAnnouncements.create",
    input: { type: "discord", url: "https://discord.com/api/webhooks/1/t", name: "socials" },
  });
  expect(p("announcements update d1 --enabled false")).toMatchObject({
    id: "postAnnouncements.update",
    input: { id: "d1", enabled: false },
  });
  expect(p("announcements remove d1")).toMatchObject({
    id: "postAnnouncements.remove",
    input: { id: "d1" },
  });
  // the server's own dry run: the payload and files, nothing sent
  expect(p("announcements test --id d1 --dry-run")).toMatchObject({
    id: "postAnnouncements.test",
    input: { id: "d1", dryRun: true },
  });
  expect(p("announcements render --id d1 --post-id p1")).toMatchObject({
    id: "postAnnouncements.render",
    input: { id: "d1", postId: "p1" },
  });
  expect(helpFor("announcements")).toContain("settings:write");
});

test("--at in local time is kept for the workspace zone; --date and --timezone go with it", () => {
  expect(p("posts schedule --text hi --channel c1 --at 20:00 --date 2026-12-12")).toMatchObject({
    when: { at: "20:00", date: "2026-12-12" },
  });
  expect(
    parse([
      "posts",
      "schedule",
      "--text",
      "hi",
      "--channel",
      "c1",
      "--at",
      "2026-12-12 20:00",
      "--timezone",
      "America/New_York",
    ]),
  ).toMatchObject({ when: { at: "2026-12-12 20:00", zone: "America/New_York" } });
  expect(
    p("posts reschedule p1 --at 20:00 --date 2026-12-12 --timezone Europe/Paris"),
  ).toMatchObject({
    id: "posts.reschedule",
    input: { id: "p1" },
    when: { at: "20:00", date: "2026-12-12", zone: "Europe/Paris" },
  });
  expect(() => p("posts schedule --text hi --channel c1 --at 20:00 --date 2026-13-40")).toThrow();
  expect(() => p("posts schedule --text hi --channel c1 --date 2026-12-12")).toThrow(/--at/);
});

test("posts preview <id> reads the saved post's preview", () => {
  expect(p("posts preview p1")).toEqual({
    name: "call",
    id: "posts.preview",
    input: { id: "p1" },
    json: false,
  });
});

test("members invite-link create and keys request-scopes", () => {
  expect(
    p(
      "members invite-link create --role member --access-role Writers --channel-set Social --uses 5 --expires 30d --domain acme.com --domain b.co --email a@x.co --sign-in google --sign-in password --approval-expires 7d --require-approval --label Team --dry-run",
    ),
  ).toMatchObject({
    id: "members.inviteLinks.create",
    input: {
      role: "org:member",
      accessRoleId: "Writers",
      channelSet: "Social",
      maxUses: 5,
      expiresInDays: 30,
      allowedEmailDomains: ["acme.com", "b.co"],
      allowedEmails: ["a@x.co"],
      allowedSignInMethods: ["google", "password"],
      joinRequestTtlDays: 7,
      requireApproval: true,
      label: "Team",
      dryRun: true,
    },
  });
  expect(p("members invite a@b.co --expires never --message hi")).toMatchObject({
    input: { email: "a@b.co", expiresInDays: "never", message: "hi" },
  });
  expect(p("members invitations --all")).toMatchObject({ input: { status: "all" } });
  expect(p("keys request-scopes members:write posts:read")).toMatchObject({
    id: "info.requestScopes",
    input: { scopes: ["members:write", "posts:read"] },
  });
});

test("broadcast --at and --theme, and the themes verb", () => {
  expect(p("broadcast plan -f x.yaml --at 2026-12-20 --theme christmas")).toMatchObject({
    verb: "plan",
    theme: "christmas",
    at: new Date("2026-12-20T12:00:00Z"),
  });
  expect(p("broadcast themes -f x.yaml")).toMatchObject({ verb: "themes", file: "x.yaml" });
  expect(() => p("broadcast plan -f x.yaml --at soon")).toThrow(UsageError);
});

test("campaign commands", () => {
  const c = pc(
    "campaign create -f x.yaml --at tomorrow --hold FlipFlip --until dec26 --confirm start,late-waves --lead 1h --notify discord:ops --notify email:a@b.c --dry-run",
  );
  expect(c).toMatchObject({
    name: "campaign",
    group: "campaign",
    verb: "create",
    dryRun: true,
    o: { file: "x.yaml", hold: "FlipFlip", notify: ["discord:ops", "email:a@b.c"] },
  });
  expect(pc("campaign hold xmas a b --until dec26").args).toEqual(["xmas", "a", "b"]);
  expect(pc("calendar --days 7").o.days).toBe("7");
  expect(p("servers holds")).toMatchObject({ group: "servers", verb: "holds" });
  expect(pc("campaign create -f x.yaml --preset xmas --at tomorrow").o.preset).toBe("xmas");
  expect(pc("campaign hold xmas @proxies --until dec26").args).toEqual(["xmas", "@proxies"]);
  expect(p("campaign simulate xmas --from tomorrow --to +7d")).toMatchObject({ verb: "simulate" });
  expect(pc("campaign preset save xmas --hold a --lead 1h").args).toEqual(["save", "xmas"]);
  expect(pc("campaign clone xmas --name x2").verb).toBe("clone");
  expect(pc("calendar --ics").o.ics).toBe(true);
  expect(p("completion zsh")).toMatchObject({ group: "completion", verb: "zsh" });
  expect(p("__complete campaigns")).toMatchObject({ group: "complete", verb: "campaigns" });
  expect(() => p("campaign preset wat x")).toThrow(UsageError);
  expect(() => p("campaign simulate xmas --from tomorrow")).toThrow(UsageError);
  expect(() => p("completion tcsh")).toThrow(UsageError);
  expect(() => p("campaign create")).toThrow(UsageError);
  expect(() => p("campaign create -f x --hold a")).toThrow(UsageError);
  expect(() => p("campaign reject xmas")).toThrow(UsageError);
  expect(() => p("notify add --to email:a --events sent")).toThrow(UsageError);
});
