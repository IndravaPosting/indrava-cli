import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { UsageError } from "#/args-error.ts";
import { dryRunLines, renderStatus, sentToLines } from "#/campaign.ts";
import { destination } from "#/campaign-args.ts";
import { minutes } from "#/campaign-create.ts";
import { applyPreset, presetOf, resolveServers } from "#/campaign-presets.ts";
import { names, script } from "#/complete.ts";

test("status is one screen: next action, servers, holds, confirmations", () => {
  const out = renderStatus({
    name: "xmas",
    state: "live",
    timezone: "America/New_York",
    next: { kind: "late wave", at: "2026-12-26T15:00:00Z" },
    servers: [
      {
        name: "Wolves",
        state: "sent",
        pings: { pinged: [{ name: "main", roleId: "123" }, "everyone"], pingedActual: [] },
        code: "WOLVES10",
        messageUrl: "https://d/1",
      },
      { name: "Wonderful", state: "failed", lastError: "webhook gone" },
      { serverKey: "0nh87m4r1z", state: "sent", pings: { pinged: [], pingedActual: ["here"] } },
    ],
    holds: [
      { name: "FlipFlip", until: "2026-12-26T15:00:00Z", onRelease: "send", reason: "ask Sam" },
    ],
    confirmations: [{ action: "late-wave:flipflip", dueAt: "2026-12-26T14:00:00Z" }],
  }).join("\n");
  expect(out).toContain("next: late wave at 2026-12-26 10:00 America/New_York");
  expect(out).toContain("Wolves\tsent\tmain=123,everyone\tWOLVES10\thttps://d/1\t");
  expect(out).toContain("Wonderful\tfailed\tnobody\t-\t-\twebhook gone");
  expect(out).toContain("0nh87m4r1z\tsent\there");
  expect(out).not.toContain("[object Object]");
  expect(out).toContain(
    "HELD FlipFlip: until 2026-12-26 10:00 America/New_York then send (ask Sam)",
  );
  expect(out).toContain("CONFIRM late-wave:flipflip: due 2026-12-26 09:00");
});

test("a destination names its kind", () => {
  expect(destination("email:a@b.c")).toBe("email:a@b.c");
  expect(destination("push")).toBe("push");
  expect(() => destination("ops")).toThrow(UsageError);
});

test("presets fill what the line left out; aliases and tags resolve to server keys", async () => {
  const o: Record<string, unknown> = { hold: "a", until: undefined };
  const f = { presets: { xmas: { hold: "b", until: "dec 26", spread: "10m" } }, aliases: {} };
  applyPreset(o, "xmas", f);
  expect(o).toEqual({ hold: "a", until: "dec 26", spread: "10m" });
  expect(() => applyPreset(o, "nope", f)).toThrow(UsageError);
  expect(presetOf({ file: "x", hold: "a", at: "now", lead: "1h" })).toEqual({
    hold: "a",
    lead: "1h",
  });
  const find = async (t: string) =>
    [
      { name: "Wolves", key: "wolves", tags: ["proxies"] },
      { name: "Other", tags: ["x"] },
    ].filter((s) => s.tags.includes(t));
  const aliases = {
    "@big": { servers: ["a", "b"] },
    "@p": { tag: "proxies" },
    "@huge": { minMembers: 1000 },
  };
  expect(await resolveServers(["Plain", "@big", "@p", "@proxies"], find, aliases)).toEqual([
    "Plain",
    "a",
    "b",
    "wolves",
  ]);
  const sized = async () => [
    { name: "S", key: "s", serverMemberCount: 50 },
    { name: "L", key: "l", serverMemberCount: 5000 },
  ];
  expect(await resolveServers(["@huge"], sized, aliases)).toEqual(["l"]);
  await expect(resolveServers(["@none"], find, {})).rejects.toThrow(UsageError);
});

test("a spread or snooze length is minutes", () => {
  expect(minutes("10m")).toBe(10);
  expect(minutes("2h")).toBe(120);
  expect(() => minutes("soon")).toThrow(UsageError);
});

test("completion scripts and cached names", async () => {
  for (const sh of ["bash", "zsh", "fish"])
    expect(script(sh)).toContain("indrava __complete campaigns");
  const dir = mkdtempSync(join(tmpdir(), "cmp-"));
  let calls = 0;
  const src = { campaigns: async () => (calls++, ["xmas", "xmas", "easter"]) };
  expect(await names("campaigns", "", src, dir, 1000)).toEqual(["xmas", "easter"]);
  await names("campaigns", "", src, dir, 2000);
  expect(calls).toBe(1);
  await names("campaigns", "", src, dir, 100_000);
  expect(calls).toBe(2);
  rmSync(dir, { recursive: true });
});

test("a dry run prints the file's plan, then the campaign: end, holds, confirmations, late waves", () => {
  const answer = {
    dryRun: true,
    name: "giveaway",
    startsAt: "2026-12-24T23:00:00Z",
    endsAt: "2026-12-27T23:00:00Z",
    ends: "default 3d",
    theme: "xmas",
    holds: [
      { server: "flipflip", until: "2026-12-26T15:00:00Z", onRelease: "ask", reason: "ask Sam" },
    ],
    confirmAt: "2026-12-24T22:00:00Z",
    lateWaves: [
      { server: "flipflip", at: "2026-12-26T15:00:00Z", confirmAt: "2026-12-26T14:00:00Z" },
      { server: "wonderful", at: "2026-12-26T15:00:00Z", confirmAt: "2026-12-26T14:00:00Z" },
      { server: "wolves", at: "2026-12-26T16:00:00Z", confirmAt: null },
    ],
    preview: null,
  };
  const out = dryRunLines(answer, "America/New_York", ["GROUP\tpartners", "PART 1\thello"], {
    flipflip: "FlipFlip",
  });
  expect(out.slice(1, 3)).toEqual(["GROUP\tpartners", "PART 1\thello"]);
  expect(out).toContain(
    "CAMPAIGN giveaway starts 2026-12-24 18:00 America/New_York, ends 2026-12-27 18:00 America/New_York (default 3d)",
  );
  expect(out).toContain("THEME xmas");
  expect(out).toContain(
    "HOLD FlipFlip until 2026-12-26 10:00 America/New_York (ask Sam), then ask",
  );
  expect(out).toContain("CONFIRM start asked at 2026-12-24 17:00 America/New_York");
  expect(out).toContain(
    "CONFIRM late wave (flipflip, wonderful) asked at 2026-12-26 09:00 America/New_York",
  );
  expect(out).toContain("LATE WAVE (wolves) at 2026-12-26 11:00 America/New_York");
  expect(dryRunLines({ ...answer, endsAt: null, ends: "none" }, "UTC")[1]).toBe(
    "CAMPAIGN giveaway starts 2026-12-24 23:00 UTC, ends: none",
  );
});

test("a test campaign says so in its dry run and its status", () => {
  expect(
    dryRunLines(
      { dryRun: true, test: true, name: "t", startsAt: "2026-12-22T23:00:00Z" } as never,
      "UTC",
    )[1],
  ).toMatch(/^TEST campaign/);
  expect(renderStatus({ name: "t", state: "scheduled", test: true })[0]).toMatch(/^TEST t/);
});

test("release prints one line per server it messages, and the refused ones", () => {
  const sentTo = [
    { serverKey: "0nh87m4r1z", name: "Wolves", partners: [{ name: "Wolves" }, { name: "Den" }] },
  ];
  const refused = [{ server: "acme", why: "not_held" }];
  expect(sentToLines({ dryRun: true, sentTo, refused })).toEqual([
    "DRY RUN: nothing changed",
    "WOULD SEND 0nh87m4r1z Wolves: Wolves, Den",
    "REFUSED acme: not_held",
  ]);
  expect(sentToLines({ sentTo, refused: [] })).toEqual(["SENT TO 0nh87m4r1z Wolves: Wolves, Den"]);
  expect(sentToLines({ sentTo, refused: [] }, "RELEASED")[0]).toMatch(/^RELEASED 0nh87m4r1z /);
  expect(sentToLines({ sentTo: [], refused })).toEqual([
    "SENT TO nobody",
    "REFUSED acme: not_held",
  ]);
});
