import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test, vi } from "vitest";

// The dry run plans the file at the start, then asks again for the servers the server's answer
// sends in a late wave, as of their release. The SDK's plan calls are faked; the CLI's are real.
const sdk = vi.hoisted(() => ({
  checkBroadcast: vi.fn(async (_api: unknown, _r: unknown, when: unknown) => ({
    when,
    problems: [{ message: "EXCLUDE Wolves from post (run: partner p1)" }, { message: "kept" }],
  })),
  planOf: vi.fn((prepared: unknown, check: unknown) => ({ prepared, check, ready: true })),
}));
vi.mock("@indrava/sdk", async (orig) => ({
  ...(await orig<object>()),
  prepareBroadcast: async () => ({
    base: {},
    m: { settings: { exclude: [{ tag: "x", from: "ping" }] } },
    to: { channelId: "c1", test: false },
  }),
  sendBody: () => ({ parts: [], targets: [] }),
  checkBroadcast: sdk.checkBroadcast,
  planOf: sdk.planOf,
}));
const { create } = await import("#/campaign-create.ts");

const dir = mkdtempSync(join(tmpdir(), "campaign-create-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const file = join(dir, "xmas.yaml");
writeFileSync(file, "parts:\n  - text: hi\ngroup: partners\n");

const start = "2026-12-22T23:00:00.000Z";
const release = "2026-12-26T15:00:00.000Z";
const api = (lateWaves: unknown[], excluded: unknown[] = []) =>
  ({
    campaign: { create: async () => ({ dryRun: true, lateWaves, excluded }) },
  }) as never;
const cmd = { o: { file, at: start, tz: "America/New_York" }, dryRun: true } as never;

test("a late-wave server's codes are planned again as of its release, the rest at the start", async () => {
  sdk.checkBroadcast.mockClear();
  const out = await create(cmd, api([{ server: "0nh87m4r1z", at: release }]), "https://api");
  expect(sdk.checkBroadcast).toHaveBeenCalledTimes(2);
  expect(sdk.checkBroadcast.mock.calls[0]?.[2]).toEqual({ sendAt: new Date(start) });
  expect(sdk.checkBroadcast.mock.calls[1]?.[2]).toEqual({
    sendAt: new Date(start),
    sendAtOf: { "0nh87m4r1z": new Date(release) },
  });
  // the printed plan is the second one
  expect((out.plan?.check as unknown as { when: unknown } | undefined)?.when).toEqual(
    sdk.checkBroadcast.mock.calls[1]?.[2],
  );
});

test("without late waves the plan is made once", async () => {
  sdk.checkBroadcast.mockClear();
  await create(cmd, api([]), "https://api");
  expect(sdk.checkBroadcast).toHaveBeenCalledTimes(1);
});

test("the servers the campaign leaves out are out of the printed plan too", async () => {
  sdk.checkBroadcast.mockClear();
  const left = [{ serverKey: "k1", name: "Wolves", partners: [{ id: "p1" }, { id: "p2" }] }];
  const out = await create(cmd, api([], left), "https://api");
  expect(sdk.checkBroadcast).toHaveBeenCalledTimes(2);
  // planned again without those partners, beside the file's own rules
  expect(sdk.checkBroadcast.mock.calls[1]?.[1]).toMatchObject({
    m: {
      settings: {
        exclude: [
          { tag: "x", from: "ping" },
          { partner: "p1", from: "post", source: "run" },
          { partner: "p2", from: "post", source: "run" },
        ],
      },
    },
  });
  // the dry run names the servers itself: the plan's line per left-out partner is dropped
  expect(out.plan?.check.problems).toEqual([{ message: "kept" }]);
});
