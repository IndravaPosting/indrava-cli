const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sends again on a 429 (refused before it ran, so a write is safe to repeat with the same
 * headers, Idempotency-Key included) after `Retry-After` (capped at 60 s), up to 5 times;
 * and on a gateway error 502/503/504 only when `safe` (sending twice changes nothing).
 */
export async function retrying(
  send: () => Promise<Response>,
  safe: boolean,
  log = (line: string) => console.error(line),
  sleep = pause,
): Promise<Response> {
  let res = await send();
  for (let tries = 1, backoff = 500; tries <= 5; tries++) {
    let wait: number;
    if (res.status === 429) {
      const after = Number(res.headers.get("retry-after") ?? res.headers.get("x-ratelimit-reset"));
      wait = Math.min(60, Math.max(1, Number.isFinite(after) ? after : 1)) * 1000;
      log(`rate limited, retrying in ${wait / 1000}s`);
    } else if (safe && [502, 503, 504].includes(res.status) && backoff <= 4000) {
      wait = backoff;
      backoff *= 2;
    } else return res;
    await sleep(wait);
    res = await send();
  }
  return res;
}
