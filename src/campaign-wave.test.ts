import { expect, test, vi } from "vitest";
import { UsageError } from "#/args-error.ts";
import { afterSendLines, sendWave, type Wave, waveLines } from "#/campaign-wave.ts";

const willSend = [
  { serverKey: "0nh87m4r1z", serverName: "Wolves", partnerName: "Wolves", parts: 3 },
  { serverKey: "partner:abc", serverName: "", partnerName: "Den", parts: 1 },
];
const skipped = [{ serverKey: "9zz", partnerName: "Foxes", reason: "already_sent" }];
const refused = [{ server: "bears", why: "not_held" }];

test("a dry run names every message the wave would send, and who is skipped and why", () => {
  expect(waveLines({ dryRun: true, willSend, skipped, refused })).toEqual([
    "DRY RUN: nothing changed",
    "WOULD SEND Wolves Wolves (3 parts)",
    "WOULD SEND partner:abc Den (1 part)",
    "SKIP 9zz Foxes: already_sent",
    "REFUSED bears: not_held",
  ]);
  expect(waveLines({ dryRun: true, willSend: [], skipped })).toEqual([
    "DRY RUN: nothing changed",
    "WOULD SEND nobody",
    "SKIP 9zz Foxes: already_sent",
  ]);
});

test("the real run counts the partners it sent to, or released", () => {
  expect(waveLines({ willSend, skipped })).toEqual([
    "sent to 2 partners: Wolves, Den",
    "SKIP 9zz Foxes: already_sent",
  ]);
  expect(waveLines({ willSend: willSend.slice(0, 1) }, "released")).toEqual([
    "released 1 partner: Wolves",
  ]);
  expect(waveLines({ willSend: [] })).toEqual(["sent to 0 partners"]);
});

const sentPlan: Wave = {
  dryRun: true,
  hasSent: true,
  willSend,
  alreadyHasIt: [
    { serverKey: "9zz", serverName: "Foxes" },
    { serverKey: "9zz", serverName: "Foxes" },
  ],
  skipped: [
    { serverKey: "9zz", partnerName: "Foxes", reason: "already_has_it" },
    { serverKey: "4aa", partnerName: "Owls", reason: "invalid_webhook" },
  ],
  refused,
};

test("after the first send the wave is two blocks, then the refused with why", () => {
  expect(afterSendLines(sentPlan)).toEqual([
    "will send to: Wolves (Wolves), partner:abc (Den)",
    "already has it, will not send: Foxes",
    "refused: 4aa Owls: invalid_webhook",
    "refused: bears: not_held",
  ]);
  expect(afterSendLines({ hasSent: true }, ["9zz"])).toEqual([
    "will send to: nobody",
    "already has it, will not send: nobody",
    "will send a SECOND copy to: 9zz",
  ]);
});

test("a campaign that has sent shows the wave and needs a yes; --yes and --dry-run do not ask", async () => {
  // no terminal, as in a script
  Object.defineProperty(process.stdin, "isTTY", { value: false, configurable: true });
  const call = vi.fn(async (o: { dryRun?: true }) =>
    o.dryRun ? sentPlan : { ...sentPlan, dryRun: false },
  );
  const stopped = await sendWave(call, {}).catch((e) => e);
  expect(stopped).toBeInstanceOf(UsageError);
  expect(stopped.message).toContain("will send to: Wolves (Wolves), partner:abc (Den)");
  expect(stopped.message).toContain("already has it, will not send: Foxes");
  expect(stopped.message).toContain("add --yes");
  // only the dry run reached the API: nothing was sent
  expect(call.mock.calls).toEqual([[{ dryRun: true }]]);

  call.mockClear();
  expect((await sendWave(call, { yes: true })).before).toEqual([]);
  expect(call.mock.calls).toEqual([[{}]]);

  call.mockClear();
  const dry = await sendWave(call, { dryRun: true });
  expect(dry.before.slice(0, 3)).toEqual([
    "DRY RUN: nothing changed",
    "will send to: Wolves (Wolves), partner:abc (Den)",
    "already has it, will not send: Foxes",
  ]);
  expect(call.mock.calls).toEqual([[{ dryRun: true }]]);
});

test("a campaign that has not sent runs as before; --again always asks", async () => {
  Object.defineProperty(process.stdin, "isTTY", { value: false, configurable: true });
  const fresh = vi.fn(async (o: { dryRun?: true }) => ({ dryRun: !!o.dryRun, willSend }));
  expect((await sendWave(fresh, {})).before).toEqual([]);
  expect(fresh.mock.calls).toEqual([[{ dryRun: true }], [{}]]);
  // its dry run prints the lines it always printed
  expect((await sendWave(fresh, { dryRun: true })).before).toEqual([]);

  fresh.mockClear();
  await expect(sendWave(fresh, { again: ["9zz"] })).rejects.toThrow(/SECOND copy to: 9zz/);
  expect(fresh.mock.calls).toEqual([[{ dryRun: true }]]);
});
