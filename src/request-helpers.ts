import { readFileSync } from "node:fs";
import { UsageError } from "#/args.ts";
import { api } from "#/session.ts";

/** The --data value as an object: JSON text, `@file`, or `-` for standard input. */
export function readData(data: string): Record<string, unknown> {
  const text =
    data === "-"
      ? readFileSync(0, "utf8")
      : data.startsWith("@")
        ? readFileSync(data.slice(1), "utf8")
        : data;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new UsageError("--data is not JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new UsageError("--data must be a JSON object");
  return parsed as Record<string, unknown>;
}

// a row per item: its plain values, tab-separated (--json has everything)
export const cell = (v: unknown) => (v === null || typeof v === "object" ? [] : [String(v)]);
export const rows = (data: unknown): string[] =>
  Array.isArray(data)
    ? data.map((row) =>
        row && typeof row === "object" ? Object.values(row).flatMap(cell).join("\t") : String(row),
      )
    : data === undefined
      ? ["Done"]
      : [JSON.stringify(data, null, 2)];

/** --dry-run: what would have been sent. */
export function dryRun(apiUrl: string, r: { method: string; path: string; body?: string }) {
  const data = {
    dryRun: true,
    method: r.method,
    url: `${apiUrl}/api/v1${r.path}`,
    ...(r.body && { body: JSON.parse(r.body) }),
  };
  return {
    data,
    lines: [`${data.method} ${data.url}`, ...(r.body ? [JSON.stringify(data.body, null, 2)] : [])],
  };
}

/** --client Crossly: the id of the client by that name (any case). */
export async function clientId(apiUrl: string, name: string): Promise<string> {
  const list = await api<{ id: string; name: string }[]>(apiUrl, "GET", "/clients");
  const found = list.filter((c) => c.name.toLowerCase() === name.toLowerCase());
  if (found.length !== 1)
    throw new UsageError(
      found.length ? `Several clients are named ${name}` : `No client named ${name}`,
    );
  return (found[0] as { id: string }).id;
}
