// posts import, for JSON and NDJSON posts (sent one by one): a post that takes its time from
// one that exists (`sameTimeAs`, `alignWith`), and what --dry-run says the batch will cost.
import { api } from "#/session.ts";

type Body = Record<string, unknown>;

export const alignsWith = (body: Body) => Boolean(body.sameTimeAs || body.alignWith);

/** The body with `sameTimeAs` or `alignWith` replaced by that post's `scheduledAt`. */
export async function aligned(
  apiUrl: string,
  raw: Body,
  timeOf = (query: string) =>
    api<{ scheduledAt: string }>(apiUrl, "GET", `/posts/import/time?${query}`),
): Promise<Body> {
  if (!alignsWith(raw)) return raw;
  const { sameTimeAs, alignWith, ...body } = raw;
  if (body.scheduledAt || (sameTimeAs && alignWith))
    throw new Error("Give scheduledAt, sameTimeAs or alignWith: one of them");
  const query = new URLSearchParams(
    sameTimeAs ? { sameTimeAs: String(sameTimeAs) } : { alignWith: String(alignWith) },
  );
  return { ...body, scheduledAt: (await timeOf(String(query))).scheduledAt };
}

/**
 * A post body for `POST /posts/costs`: all of it, so the API prices the text each channel would
 * really send (templates, copy, sets), less what only a save means.
 */
export function costPost(body: Body) {
  const { action: _, idempotencyKey: __, ...post } = body;
  return post;
}

export type Cost = {
  platform: string;
  channelId: string;
  unit: "USD" | "units";
  needed: number;
  left: number;
  resetsAt?: string;
  leftOut: number[];
  // absent from an API older than 2026-12-23
  balance?: number;
  committed?: number;
  after?: number;
  leftOutRows?: { line: number; reason: string; needs: number; has: number }[];
};

const WHY: Record<string, string> = {
  x_credits_short: "not paid for",
  quota_units_short: "waits for the reset",
  quota_uploads_reached: "waits for the reset (the day's uploads are used)",
};

/**
 * `POST /posts/costs` for a dry run. An API that does not have the call yet (404), or has it
 * with an older, stricter body (400), costs nothing to say: one line, and the dry run ends as
 * it would have without it.
 */
export async function batchCosts(
  ask: () => Promise<{ costs: Cost[] }>,
  row: (n: number) => string,
): Promise<{ costs: Cost[]; lines: string[] }> {
  try {
    const { costs } = await ask();
    return { costs, lines: costLines(costs, row) };
  } catch (e) {
    if (![400, 404].includes((e as { status?: number }).status ?? 0)) throw e;
    return { costs: [], lines: ["cost\tcosts unavailable on this server"] };
  }
}

/** A line per channel that spends an allowance: what the batch needs, what is left, which rows miss out. */
export const costLines = (
  costs: Cost[] | undefined,
  row: (n: number) => string,
  channel: (id: string) => string = (id) => id.slice(0, 8),
): string[] =>
  (costs ?? []).map((c) => {
    const amount = (n: number) =>
      c.unit === "USD" ? `$${n.toFixed(2)}` : `${n.toLocaleString("en-US")} units`;
    const rows = c.leftOutRows?.length
      ? c.leftOutRows.map(
          (r) =>
            `${row(r.line)} (${WHY[r.reason] ?? r.reason}: needs ${amount(r.needs)}, ${amount(r.has)} there)`,
        )
      : c.leftOut.length
        ? [
            `${c.unit === "USD" ? "not paid for" : "waits for the reset"}: ${c.leftOut.map(row).join(", ")}`,
          ]
        : [];
    const out = rows.length ? `; left out: ${rows.join(", ")}` : "";
    const until = c.resetsAt ? ` until ${c.resetsAt}` : "";
    const has =
      c.balance === undefined
        ? `${amount(c.left)} left`
        : `balance ${amount(c.balance)}, already scheduled ${amount(c.committed ?? 0)}, ${amount(c.after ?? 0)} left after`;
    return `cost\t${c.platform} ${channel(c.channelId)}: needs ${amount(c.needed)}, ${has}${until}${out}`;
  });
