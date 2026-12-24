import { expect, test } from "vitest";
import { aligned, batchCosts, costLines, costPost } from "#/import-align.ts";

test("sameTimeAs and alignWith become the scheduledAt of the post they name", async () => {
  const asked: string[] = [];
  const timeOf = async (query: string) => {
    asked.push(query);
    return { scheduledAt: "2026-12-24T20:00:00.000Z" };
  };
  expect(await aligned("", { text: "a", sameTimeAs: "0401e9a6" }, timeOf)).toEqual({
    text: "a",
    scheduledAt: "2026-12-24T20:00:00.000Z",
  });
  await aligned("", { text: "b", alignWith: "launch 1" }, timeOf);
  expect(asked).toEqual(["sameTimeAs=0401e9a6", "alignWith=launch+1"]);
  // a post that names neither is not looked up
  expect(await aligned("", { text: "c" }, timeOf)).toEqual({ text: "c" });
  expect(asked).toHaveLength(2);
  await expect(
    aligned("", { sameTimeAs: "0401e9a6", scheduledAt: "2026-12-24T20:00:00Z" }, timeOf),
  ).rejects.toThrow("one of them");
  await expect(aligned("", { sameTimeAs: "a", alignWith: "b" }, timeOf)).rejects.toThrow();
});

test("a body is cut down to what the cost check reads", () => {
  expect(
    costPost({
      text: ["one", "two"],
      targets: [{ channelId: "c1", settings: { title: "T" }, extra: 1 }],
      scheduledAt: "2026-12-24T20:00:00Z",
      campaign: "spring",
    }),
  ).toEqual({
    text: ["one", "two"],
    targets: [{ channelId: "c1", settings: { title: "T" }, extra: 1 }],
    scheduledAt: "2026-12-24T20:00:00Z",
    campaign: "spring",
  });
  expect(costPost({ text: "a", action: "schedule", idempotencyKey: "k" })).toEqual({ text: "a" });
});

test("cost lines say what is needed, what is left and which rows miss out", () => {
  expect(
    costLines(
      [
        { platform: "x", channelId: "c1", unit: "USD", needed: 1.2, left: 0.4, leftOut: [3, 4] },
        {
          platform: "youtube",
          channelId: "0401e9a6-1111",
          unit: "units",
          needed: 4800,
          left: 3200,
          resetsAt: "2026-12-25T08:00:00.000Z",
          leftOut: [],
        },
      ],
      (n) => `#${n}`,
    ),
  ).toEqual([
    "cost\tx c1: needs $1.20, $0.40 left; left out: not paid for: #3, #4",
    "cost\tyoutube 0401e9a6: needs 4,800 units, 3,200 units left until 2026-12-25T08:00:00.000Z",
  ]);
});

test("cost lines say the balance, what is already scheduled, what is left and why a row is left out", () => {
  expect(
    costLines(
      [
        {
          platform: "x",
          channelId: "c1",
          unit: "USD",
          balance: 1,
          committed: 0.4,
          needed: 0.8,
          left: 0.6,
          after: 0.2,
          leftOut: [3],
          leftOutRows: [{ line: 3, reason: "x_credits_short", needs: 0.4, has: 0.2 }],
        },
      ],
      (n) => `#${n}`,
    ),
  ).toEqual([
    "cost\tx c1: needs $0.80, balance $1.00, already scheduled $0.40, $0.20 left after; left out: #3 (not paid for: needs $0.40, $0.20 there)",
  ]);
});

test("an API without the costs call says so in one line and fails nothing", async () => {
  const missing = Object.assign(new Error("Not found"), { status: 404 });
  expect(await batchCosts(() => Promise.reject(missing), String)).toEqual({
    costs: [],
    lines: ["cost\tcosts unavailable on this server"],
  });
  // an API on an older, stricter body refuses the call: the same line
  const strict = Object.assign(new Error("Bad request"), { status: 400 });
  expect((await batchCosts(() => Promise.reject(strict), String)).lines).toEqual([
    "cost\tcosts unavailable on this server",
  ]);
  // any other failure is still a failure
  const down = Object.assign(new Error("Bad gateway"), { status: 502 });
  await expect(batchCosts(() => Promise.reject(down), String)).rejects.toBe(down);
  expect((await batchCosts(() => Promise.resolve({ costs: [] }), String)).lines).toEqual([]);
});
