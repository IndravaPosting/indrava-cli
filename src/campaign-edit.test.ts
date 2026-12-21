import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { campaignArgs } from "#/campaign-args.ts";
import { createBody, isExport, span } from "#/campaign-create.ts";
import { diffLines, edit, editBody, versionLine } from "#/campaign-edit.ts";

const dir = mkdtempSync(join(tmpdir(), "campaign-edit-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const exported = {
  name: "xmas",
  at: "2026-12-22T23:00:00.000Z",
  tz: "UTC",
  test: false,
  file: { group: "partners" },
  config: { lengthHours: 24, holds: [{ server: "wolves", until: "2026-12-24T00:00:00.000Z" }] },
  version: 3,
};
const exportFile = join(dir, "campaign.json");
writeFileSync(exportFile, JSON.stringify(exported));
const api = {
  campaign: { export: async () => exported, status: async () => ({ timezone: "UTC" }) },
  servers: { find: async () => [] },
};
const body = (argv: string[]) =>
  editBody(campaignArgs(["campaign", "edit", "xmas", ...argv]), api as never, "https://api");

test("edit flags become the PATCH body, with the current version", async () => {
  expect(
    await body([
      "--confirm",
      "none",
      "--ends",
      "none",
      "--unhold",
      "wolves,flip",
      "--hold",
      "cats",
      "--until",
      "2026-12-25T00:00:00Z",
      "--name",
      "n",
      "--dry-run",
    ]),
  ).toEqual({
    confirm: null,
    endsAt: null,
    holdsRemove: ["wolves", "flip"],
    holdsAdd: [{ server: "cats", until: "2026-12-25T00:00:00.000Z" }],
    name: "n",
    version: 3,
    dryRun: true,
  });
  expect(await body(["--version", "7", "--spread", "10m", "--only-start"])).toEqual({
    version: 7,
    spread: { minutes: 10 },
    onlyStart: true,
  });
});

test("edit -f with an export applies all its fields", async () => {
  const b = await body(["-f", exportFile]);
  expect(b).toMatchObject({
    name: "xmas",
    at: exported.at,
    file: exported.file,
    holds: exported.config.holds,
    confirm: null,
    endsAt: "2026-12-23T23:00:00.000Z",
    version: 3,
  });
});

test("create -f with an export sends it as the body; flags override", async () => {
  expect(isExport(exported)).toBe(true);
  expect(isExport({ parts: [], group: "g" })).toBe(false);
  const c = campaignArgs(["campaign", "create", "-f", exportFile, "--name", "again"]);
  const { body: b } = await createBody(c, api as never, "https://api");
  expect(b).toMatchObject({ name: "again", at: exported.at, file: exported.file, tz: "UTC" });
  expect(b.config).toEqual(exported.config);
  expect((b as { version?: number }).version).toBeUndefined();
});

test("a diff prints one line per change, refusals, and the dry run", () => {
  expect(
    diffLines({
      dryRun: true,
      version: 3,
      diff: [
        { field: "at", old: "a", new: "b" },
        { field: "hold", server: "wolves", old: null, new: { until: "x" } },
      ],
      refused: [{ field: "file", why: "already sent" }],
    }),
  ).toEqual([
    "AT a -> b",
    'HOLD wolves null -> {"until":"x"}',
    "REFUSED file: already sent",
    "DRY RUN: nothing changed",
  ]);
});

test("edit -f export keeps config keys without a field of their own; --notify is sent", async () => {
  const f = join(dir, "more.json");
  writeFileSync(
    f,
    JSON.stringify({
      ...exported,
      config: { ...exported.config, codeProgram: { p: 1 }, pings: "x" },
    }),
  );
  const b = await body(["-f", f, "--notify", "email:a@b.c"]);
  expect(b.file).toEqual({ group: "partners", campaign: { codeProgram: { p: 1 }, pings: "x" } });
  expect(b.notify).toEqual(["email:a@b.c"]);
});

test("--test and --preset are refused on edit; --by is a list; spans are checked", async () => {
  await expect(body(["--test"])).rejects.toThrow(/promote/);
  await expect(body(["--preset", "p"])).rejects.toThrow(/create/);
  expect(
    (await body(["--confirm", "start", "--by", "a@x.y, b", "--lead", "1h30m"])).confirm,
  ).toEqual({
    before: ["start"],
    by: ["a@x.y", "b"],
    lead: "1h30m",
  });
  await expect(body(["--confirm", "start", "--timeout", "soon"])).rejects.toThrow(/--timeout/);
  expect(span("2 d", "--lead")).toBe("2d");
  expect(() => span("1h30", "--lead")).toThrow();
});

const changed = Object.assign(new Error("changed"), { code: "campaign_changed" });
const retry = (fields: string[]) => {
  const sent: unknown[] = [];
  const a = {
    ...api,
    campaign: {
      ...api.campaign,
      versions: async () => [
        { version: 3, at: "2026-12-20T00:00:00Z", fields: ["at"] },
        { version: 4, at: "2026-12-21T00:00:00Z", by: "sam", fields },
      ],
      edit: async (_id: string, b: { version: number }) => {
        sent.push(b.version);
        if (b.version === 3) throw changed;
        return { dryRun: false, version: 5, diff: [] };
      },
    },
  };
  return {
    sent,
    run: () =>
      edit(campaignArgs(["campaign", "edit", "xmas", "--name", "n"]), a as never, "https://api"),
  };
};

test("a 409 is retried once at the new version when the fields changed meanwhile are others", async () => {
  const t = retry(["theme"]);
  const { lines } = await t.run();
  expect(t.sent).toEqual([3, 4]);
  expect(lines[1]).toBe("v4\t2026-12-21 00:00 UTC\tsam\ttheme");
});

test("a 409 stops when someone changed the same field", async () => {
  const t = retry(["name"]);
  await expect(t.run()).rejects.toThrow(/Not applied: name/);
  expect(t.sent).toEqual([3]);
});

test("versions print one line each", () => {
  expect(versionLine({ version: 2, at: "2026-12-21T10:00:00Z", fields: [] })).toBe(
    "v2\t2026-12-21 10:00 UTC\t-\t-",
  );
});
