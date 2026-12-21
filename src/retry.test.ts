import { expect, test, vi } from "vitest";
import { retrying } from "#/retry.ts";

const answer = (status: number, headers: Record<string, string> = {}) =>
  new Response("{}", { status, headers });

test("a 429 waits Retry-After (capped at 60 s), says so, and sends again", async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce(answer(429, { "retry-after": "7" }))
    .mockResolvedValueOnce(answer(429, { "retry-after": "500" }))
    .mockResolvedValueOnce(answer(200));
  const log = vi.fn();
  const sleep = vi.fn(async () => {});
  expect((await retrying(send, false, log, sleep)).status).toBe(200);
  expect(sleep.mock.calls).toEqual([[7000], [60000]]);
  expect(log).toHaveBeenCalledWith("rate limited, retrying in 7s");
});

test("gives up after five retries; a 503 is retried only when safe", async () => {
  const limited = vi.fn(async () => answer(429, { "retry-after": "1" }));
  expect(
    (
      await retrying(
        limited,
        true,
        () => {},
        async () => {},
      )
    ).status,
  ).toBe(429);
  expect(limited).toHaveBeenCalledTimes(6);
  const down = vi.fn(async () => answer(503));
  await retrying(
    down,
    false,
    () => {},
    async () => {},
  );
  expect(down).toHaveBeenCalledTimes(1);
  await retrying(
    down,
    true,
    () => {},
    async () => {},
  );
  expect(down).toHaveBeenCalledTimes(6); // 1 unsafe + 5 safe
});
