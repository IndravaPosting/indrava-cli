import { expect, test } from "vitest";
import { stateLines, summaryLine } from "#/broadcast-edits.ts";
import { editsArgs } from "#/broadcast-edits-args.ts";

test("the summary line names each kind of skip, and failed or retrying only when any", () => {
  expect(
    summaryLine({
      done: 32,
      skipped: { dead_webhook: 1, message_gone: 1, superseded: 1 },
      failed: 0,
      retrying: 0,
    }),
  ).toBe("32 done, 3 skipped (1 dead webhook, 1 message gone, 1 superseded)");
  expect(
    summaryLine({
      done: 2,
      skipped: { dead_webhook: 0, message_gone: 0, superseded: 0 },
      failed: 1,
      retrying: 2,
    }),
  ).toBe("2 done, 1 failed, 2 retrying");
});

test("state lines leave out what is done and show Discord's code", () => {
  const rows = [
    { sendId: "s1", partnerId: "p1", partIndex: 0, serverKey: "acme", state: "done" },
    { sendId: "s2", partnerId: "p2", partIndex: 1, state: "failed", code: 50035, reason: "Bad" },
  ];
  expect(stateLines(rows)).toEqual(["  failed\tpart 2\tp2\tDiscord 50035\tBad"]);
  expect(stateLines(rows, true)).toHaveLength(2);
});

test("edits update takes a time, a change or both; the other verbs take neither", () => {
  expect(
    editsArgs(["update", "e1", "--at", "2026-12-31T18:00:00Z", "--patch", '{"buttons":[]}']),
  ).toMatchObject({
    name: "broadcast edits",
    verb: "update",
    id: "e1",
    at: "2026-12-31T18:00:00.000Z",
    change: { buttons: [] },
    dryRun: false,
  });
  expect(editsArgs(["list", "post_1", "--all"])).toMatchObject({ verb: "list", all: true });
  expect(() => editsArgs(["update", "e1"])).toThrow(/needs --at/);
  expect(() => editsArgs(["update", "e1", "--at", "soon"])).toThrow(/no time/);
  expect(() => editsArgs(["get", "e1", "--dry-run"])).toThrow(/go with edits update/);
  expect(() => editsArgs(["cancel", "e1"])).toThrow(/Usage/);
});
