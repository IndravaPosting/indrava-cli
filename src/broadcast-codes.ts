// The codes of a broadcast file in `plan` and `preview`: asked of the API, nothing is minted.
import type { Manifest } from "#/manifest.ts";
import { api } from "#/session.ts";

type Problem = { message?: string; code?: string; server?: string } | string;
export type Suggested = {
  serverKey: string;
  partnerKeys?: string[];
  code: string | null;
  window?: { startsAt?: string; endsAt?: string | null; expiresAt?: string | null };
  discount?: { type: string; value: number; currency?: string } | null;
  problems?: Problem[];
  /** the override that matched this server, e.g. `group:Crossly VIP` */
  override?: string | null;
  /** the provider metadata as rendered for this server */
  metadata?: Record<string, string>;
};

/** What each server's code would be, for a send now (no provider is called). */
export async function suggestCodes(
  apiUrl: string,
  m: Manifest,
  groupId: string,
  test: boolean,
  partnerIds?: string[],
): Promise<Suggested[]> {
  if (!m.codes) return [];
  const r = await api<Suggested[] | { servers: Suggested[] }>(
    apiUrl,
    "POST",
    "/broadcasts/codes/suggest",
    {
      groupId,
      codes: m.codes,
      fileName: m.name,
      sendAt: new Date().toISOString(),
      test,
      ...(partnerIds && { partnerIds }),
    },
  );
  return Array.isArray(r) ? r : r.servers;
}

const say = (p: Problem) => (typeof p === "string" ? p : (p.message ?? p.code ?? "problem"));
const deal = (d: Suggested["discount"]) =>
  !d ? "" : d.type === "percent" ? `${d.value}%` : `${d.currency === "EUR" ? "€" : "$"}${d.value}`;

/** The plan's lines for the codes, and each problem as an error (an empty or clashing code stops the send). */
export function codeLines(list: Suggested[]) {
  const problems = list.flatMap((s) =>
    (s.problems ?? []).map((p) => ({
      message: `codes, ${s.serverKey}: ${say(p)}`,
      severity: "error",
    })),
  );
  const lines = list
    .map((s) =>
      [
        "CODE",
        s.serverKey,
        s.code ?? "(none)",
        `${s.window?.startsAt?.slice(0, 16) ?? "now"} to ${s.window?.endsAt?.slice(0, 16) ?? "never"}`,
        s.window?.expiresAt ? `expires ${s.window.expiresAt.slice(0, 16)}` : "",
        deal(s.discount),
        s.override ? `override ${s.override}` : "",
      ]
        .filter(Boolean)
        .join("\t"),
    )
    .flatMap((line, i) => [
      line,
      ...Object.entries(list[i]?.metadata ?? {}).map(([k, v]) => `  ${k}\t${v}`),
    ]);
  return { lines, problems };
}

/** A part as one partner's server would see it: {code}, {code|X}, {code.discount} and {code.endsAt:R} filled in. */
export function fillCode<T>(value: T, s: Suggested | undefined): T {
  if (!s?.code) return value;
  const end = s.window?.endsAt ? new Date(s.window.endsAt) : undefined;
  const known: Record<string, string | undefined> = {
    code: s.code,
    "code.discount": deal(s.discount) || undefined,
    "code.endsAt": end?.toISOString(),
  };
  const text = JSON.stringify(value).replace(
    /\{(code(?:\.\w+)?)(?::([tTdDfFsSR]))?(?:\|[^{}"]*)?\}/g,
    (whole, key: string, style?: string) => {
      const v = known[key];
      if (!v) return whole;
      const out = style && end ? `<t:${Math.floor(+end / 1000)}:${style}>` : v;
      return JSON.stringify(out).slice(1, -1);
    },
  );
  return JSON.parse(text) as T;
}
