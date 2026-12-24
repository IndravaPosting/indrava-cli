import { afterEach, expect, test, vi } from "vitest";
import { parse, UsageError } from "#/args.ts";
import { changeLines, channelSets, ownLines, templateLines } from "#/channel-sets.ts";

// no API: the calls are collected; GET /sets answers one set of two channels
const calls = vi.hoisted(() => [] as unknown[][]);
vi.mock("#/session.ts", async (orig) => ({
  ...(await orig<object>()),
  api: async (_url: string, method: string, path: string, body?: unknown) => {
    calls.push([method, path, body]);
    if (path === "/sets") return [{ id: "s1", name: "reels", channelIds: ["c1", "c2"] }];
    if (path === "/clients") return method === "GET" ? [{ id: "k1", name: "Acme" }] : body;
    return { templateChannelId: null, templates: null, announce: null, ...(body as object) };
  },
}));
afterEach(() => {
  calls.length = 0;
});
const run = (line: string) => {
  const cmd = p(line);
  if (cmd.name !== "channel-sets") throw new Error(cmd.name);
  return channelSets(cmd, "http://api");
};

const p = (line: string) => parse(line.split(" "));

test("channel-sets add|remove name a set and channels; delete names the whole set", () => {
  expect(
    p("channel-sets add reels c1 c2,c3 --template-from c0 --apply-to-scheduled"),
  ).toMatchObject({
    name: "channel-sets",
    verb: "add",
    set: "reels",
    channels: ["c1", "c2", "c3"],
    templateFrom: "c0",
    applyToScheduled: true,
  });
  expect(p("channel-sets remove reels c1 --dry-run")).toMatchObject({
    name: "channel-sets",
    verb: "remove",
    dryRun: true,
    applyToScheduled: false,
  });
  expect(p("channel-sets delete reels")).toMatchObject({ name: "channel-sets", verb: "delete" });
  expect(p("channel-sets delete reels")).not.toHaveProperty("confirm");
  // the old way to delete a set is one forgotten channel away from a removal: it has to be confirmed
  expect(p("channel-sets remove s1")).toMatchObject({ verb: "delete", set: "s1", confirm: true });
  expect(p("channel-sets remove s1 --yes")).toMatchObject({ verb: "delete", yes: true });
  expect(() => p("channel-sets delete reels c1")).toThrow(UsageError);
  expect(() => p("channel-sets delete")).toThrow(UsageError);
  expect(() => p("channel-sets remove reels --apply-to-scheduled")).toThrow(UsageError);
  expect(() => p("channel-sets add reels")).toThrow(UsageError);
  expect(() => p("channel-sets remove reels c1 --template-from c0")).toThrow(UsageError);
});

test("channels connect --invite takes the set and the template channel", () => {
  expect(
    p("channels connect mastodon --invite --add-to-set reels --template-from=c0"),
  ).toMatchObject({
    name: "channels connect",
    invite: true,
    addToSet: "reels",
    templateFrom: "c0",
  });
  expect(() => p("channels connect mastodon --add-to-set reels")).toThrow(UsageError);
});

test("a set change says what happened and asks about the scheduled posts", () => {
  const lines = changeLines({
    added: ["c9"],
    templates: [{ channelId: "c9", template: "copied", leftOut: ["boardId"] }],
    scheduledPosts: { count: 8, postIds: [] },
  });
  expect(lines[0]).toBe("Added: c9");
  expect(lines[1]).toContain("left out: boardId");
  expect(lines[2]).toBe(
    "8 scheduled posts were made from this set; add the new channel to them? (--apply-to-scheduled, with --dry-run to list what would happen)",
  );
  expect(
    changeLines({
      added: ["c9"],
      scheduledPosts: { count: 1, postIds: ["p1"] },
      applied: [
        {
          postId: "p1",
          ok: true,
          added: [],
          refused: [{ channelId: "c9", reason: "no video" }],
        },
      ],
    }).at(-1),
  ).toBe("  p1: refused c9 (no video)");
});

test("an empty set-templates list explains itself; a default template shows both texts", () => {
  expect(ownLines("setTemplates.list", [])?.[0]).toContain("starter content the web composer");
  const lines = ownLines("channelTemplates.get", {
    source: "default",
    text: "{body}\n\n{link}\n\n{hashtags}",
    shortText: "{short}\n\n{link}",
    title: null,
    firstComment: null,
    rule: "A post whose copy has `short` gets `shortText`.",
  });
  expect(lines).toContain('shortText\t"{short}\\n\\n{link}"');
  expect(ownLines("channelTemplates.get", { source: "channel" })).toBeUndefined();
});

test("the defaults of a set: its template (shown, copied, from a file, cleared) and its announcement", () => {
  expect(p("channel-sets template reels")).toMatchObject({ verb: "template", set: "reels" });
  expect(p("channel-sets template reels --from c1 --provider mastodon")).toMatchObject({
    verb: "template",
    templateFrom: "c1",
    provider: "mastodon",
  });
  expect(p("channel-sets template reels -f tpl.yaml")).toMatchObject({ file: "tpl.yaml" });
  expect(p("channel-sets template reels --clear")).toMatchObject({ clear: true });
  // one way at a time, and a platform only with one
  expect(() => p("channel-sets template reels --clear --from c1")).toThrow(UsageError);
  expect(() => p("channel-sets template reels --provider x")).toThrow(UsageError);
  expect(p("channel-sets announce reels d1,d2")).toMatchObject({
    name: "channel-sets",
    verb: "announce",
    channels: ["d1", "d2"],
  });
  expect(p("clients announce Acme none")).toMatchObject({ client: true, channels: ["none"] });
  expect(() => p("channel-sets announce reels")).toThrow(UsageError);
  expect(() => p("channel-sets announce reels none d1")).toThrow(UsageError);
  const t = { text: "{body}", title: null, firstComment: null, settings: {} };
  expect(
    templateLines({
      templates: { default: t, providers: { mastodon: t } },
      templateChannelId: "c0",
    }),
  ).toEqual([
    `mastodon\t${JSON.stringify(t)}`,
    `default\t${JSON.stringify(t)}`,
    "template channel\tc0",
  ]);
  expect(templateLines({ templates: null, templateChannelId: null })).toHaveLength(1);
});

test("remove <set> without a channel deletes nothing unless it is confirmed; delete does", async () => {
  // no terminal: the question cannot be asked
  Object.defineProperty(process.stdin, "isTTY", { value: false, configurable: true });
  await expect(run("channel-sets remove reels")).rejects.toThrow(
    /whole channel set "reels" \(s1, 2 channels\)[\s\S]*channel-sets delete reels/,
  );
  expect(calls.some(([method]) => method === "DELETE")).toBe(false);
  expect((await run("channel-sets delete reels --dry-run")).lines[0]).toContain("would delete");
  expect(calls.some(([method]) => method === "DELETE")).toBe(false);
  expect((await run("channel-sets remove reels --yes")).lines).toEqual([
    'Deleted channel set "reels" (s1, 2 channels)',
  ]);
  expect((await run("channel-sets delete s1")).data).toEqual({ id: "s1", deleted: true });
  expect(calls.filter(([method]) => method === "DELETE")).toEqual([
    ["DELETE", "/sets/s1", undefined],
    ["DELETE", "/sets/s1", undefined],
  ]);
});

test("--dry-run of the defaults is the server's: dryRun goes in the body", async () => {
  expect(p("channel-sets announce reels d1 --dry-run")).toMatchObject({ dryRun: true });
  const set = await run("channel-sets announce reels d1 --dry-run");
  expect(calls.at(-1)).toEqual(["PUT", "/sets/s1", { announce: ["d1"], dryRun: true }]);
  expect(set.lines).toEqual([
    "Dry run: nothing was changed",
    "Posts made by an API key without announce go to: d1",
  ]);
  await run("channel-sets template reels --clear --provider mastodon --dry-run");
  expect(calls.at(-1)).toEqual([
    "PUT",
    "/sets/s1",
    { templates: { providers: { mastodon: null } }, dryRun: true },
  ]);
  const client = await run("clients announce Acme none --dry-run");
  expect(calls.at(-1)).toEqual([
    "POST",
    "/clients",
    { id: "k1", name: "Acme", announce: null, dryRun: true },
  ]);
  expect(client.lines[0]).toBe("Dry run: nothing was changed");
  // without the flag nothing says dryRun
  await run("channel-sets announce reels none");
  expect(calls.at(-1)).toEqual(["PUT", "/sets/s1", { announce: null }]);
});
