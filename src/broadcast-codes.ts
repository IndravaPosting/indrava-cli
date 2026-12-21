// The codes of a broadcast file in `plan` and `preview`: asked of the API, nothing is minted.
import { spawn } from "node:child_process";
import { UsageError } from "#/args-error.ts";
import type { Manifest } from "#/manifest.ts";
import { api } from "#/session.ts";

type Problem =
  | { message?: string; code?: string; server?: string; level?: "error" | "warn" }
  | string;
type Provider = { id: string; name: string; duplicates: string[] };
export type Suggested = {
  serverKey: string;
  partnerKeys?: string[];
  code: string | null;
  window?: { startsAt?: string; endsAt?: string | null; expiresAt?: string | null };
  discount?: { type: string; value: number; currency?: string } | null;
  problems?: Problem[];
  /** the override that matched this server, e.g. `group:Crossly VIP` */
  override?: string | null;
  /** a minted test code's link and deal (preview --mint) */
  url?: string | null;
  deal?: string | null;
  /** the provider metadata as rendered for this server */
  metadata?: Record<string, string>;
  /** the zone the window's times are in */
  timezone?: string;
  /** a failed mint would show the program's fallback code */
  fallback?: boolean;
  variables?: Record<string, string>;
  /** the code source the file's name resolved to (the same on every row) */
  provider?: Provider;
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

/** The plan's lines for the codes; a problem is an error (it stops the send) unless the API calls it a warning. */
export function codeLines(list: Suggested[]) {
  const level = (p: Problem) => (typeof p !== "string" && p.level === "warn" ? "warn" : "error");
  const problems = list.flatMap((s) =>
    (s.problems ?? []).map((p) => ({
      message: `codes, ${s.serverKey}: ${say(p)}`,
      severity: level(p),
    })),
  );
  const prov = list[0]?.provider;
  if (prov?.duplicates.length)
    problems.push({
      message: `codes: ${prov.duplicates.length + 1} code sources are named "${prov.name}" (${prov.id}, ${prov.duplicates.join(", ")}): ${prov.id} is used; give one a new name or use its id in the file`,
      severity: "warn",
    });
  const lines = list
    .map((s) =>
      [
        "CODE",
        s.serverKey,
        s.code ?? "(none)",
        `${s.window?.startsAt?.slice(0, 16) ?? "now"} to ${s.window?.endsAt?.slice(0, 16) ?? "never"}${s.timezone ? ` ${s.timezone}` : ""}`,
        s.window?.expiresAt ? `expires ${s.window.expiresAt.slice(0, 16)}` : "",
        deal(s.discount),
        s.fallback ? "FALLBACK" : "",
        s.override ? `override ${s.override}` : "",
      ]
        .filter(Boolean)
        .join("\t"),
    )
    .flatMap((line, i) => [
      line,
      ...Object.entries(list[i]?.metadata ?? {}).map(([k, v]) => `  ${k}\t${v}`),
    ]);
  return { lines: prov ? [`PROVIDER\t${prov.name}\t${prov.id}`, ...lines] : lines, problems };
}

/** `plan --json`: the whole plan, every problem as {level, code, partner, part, message}. */
export function planJson(
  c: {
    servers: { picked: string[] }[];
    codes: Suggested[];
    problems: { message: string; severity?: string; code?: string; part?: number }[];
  },
  parts: { id: string }[],
  pattern?: string,
) {
  return {
    parts: parts.map((p) => p.id),
    partners: c.codes.flatMap((s) =>
      (s.partnerKeys ?? []).map((key) => ({ key, server: s.serverKey, values: s.variables ?? {} })),
    ),
    codes: c.codes.map((s) => ({
      server: s.serverKey,
      suggested: s.code,
      pattern: pattern ?? null,
      variables: s.variables,
      override: s.override ?? null,
      metadata: s.metadata ?? {},
      window: { ...s.window, zone: s.timezone },
      discount: s.discount,
      fallback: !!s.fallback,
    })),
    problems: c.problems.map((p) => ({
      level: p.severity ?? "error",
      code: p.code ?? null,
      partner:
        c.codes.find((s) => p.message.startsWith(`codes, ${s.serverKey}:`))?.partnerKeys?.[0] ??
        null,
      part: p.part === undefined ? null : p.part,
      message: p.message,
    })),
  };
}

/** `send --open`: each message's jump link, the first opened with the system's opener. */
export function openFirst(
  sends: { partIndex: number; partnerName: string | null; jumpUrl?: string | null }[],
) {
  const links = sends.filter((x) => x.jumpUrl);
  const first = links[0]?.jumpUrl;
  if (!first) return ["OPEN\tno message link is known yet (the Discord server is not learnt)"];
  const [cmd, ...args] =
    process.platform === "darwin"
      ? ["open", first]
      : process.platform === "win32"
        ? ["cmd", "/c", "start", "", first]
        : ["xdg-open", first];
  // an opener that is missing is not a failed send
  spawn(cmd as string, args, { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
  return links.map((x) => `OPEN\tpart ${x.partIndex + 1}\t${x.partnerName ?? ""}\t${x.jumpUrl}`);
}

/** The partner's server in a preview; with --test --mint it has a real test code, link and deal from the provider. */
export async function previewCode(
  apiUrl: string,
  r: { m: Manifest; group: { id: string }; to: { test: boolean } },
  partnerId: string,
  cmd: { mint: boolean; test: boolean },
): Promise<Suggested | undefined> {
  const [planned] = await suggestCodes(apiUrl, r.m, r.group.id, cmd.test, [partnerId]);
  if (!cmd.mint) return planned;
  if (!cmd.test || !r.m.codes) throw new UsageError("--mint needs --test and a file with codes");
  const made = await api<
    { serverKey: string | null; code: string | null; url: string | null; deal: string | null }[]
  >(apiUrl, "POST", "/broadcasts/codes/preview-mint", {
    codes: r.m.codes,
    groupId: r.group.id,
    fileName: r.m.name,
    partnerIds: [partnerId],
  });
  const x = made.find((c) => c.serverKey === (planned?.serverKey ?? null)) ?? made[0];
  if (!x?.code)
    throw new UsageError(
      "The code source made no test code: `indrava codes provider-test` shows why",
    );
  return { ...(planned as Suggested), code: x.code, url: x.url, deal: x.deal };
}

/** A part as one partner's server would see it: {code}, {code|X}, {code.discount} and {code.endsAt:R} filled in. */
export function fillCode<T>(value: T, s: Suggested | undefined): T {
  if (!s?.code) return value;
  const end = s.window?.endsAt ? new Date(s.window.endsAt) : undefined;
  const known: Record<string, string | undefined> = {
    code: s.code,
    "code.discount": deal(s.discount) || undefined,
    "code.url": s.url ?? undefined,
    "code.deal": s.deal ?? undefined,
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
