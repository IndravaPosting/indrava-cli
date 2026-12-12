// posts import: a JSON or NDJSON file of `posts schedule -f` bodies, or a CSV for POST /posts/import;
// --every/--at/--start give the posts without a time one each, in file order. Temporal is a global in Node 26.
import { existsSync, statSync } from "node:fs";
import { UsageError } from "#/args.ts";

/** --every, --at (HH:mm), --start (YYYY-MM-DD) and the zone they are read in. */
export type Cadence = { every: string; at?: string; start?: string; zone: string };

/** A JSON array, one JSON object, or one object per line (NDJSON); undefined when the text is not JSON (a CSV). */
export function readBodies(text: string): Record<string, unknown>[] | undefined {
  const t = text.trim();
  if (!t.startsWith("[") && !t.startsWith("{")) return undefined;
  let list: unknown[];
  try {
    const one = JSON.parse(t);
    list = Array.isArray(one) ? one : [one];
  } catch {
    list = t
      .split("\n")
      .filter((l) => l.trim())
      .map((l, i) => {
        try {
          return JSON.parse(l);
        } catch {
          throw new UsageError(`Line ${i + 1} is not JSON`);
        }
      });
  }
  for (const [i, b] of list.entries())
    if (!b || typeof b !== "object" || Array.isArray(b))
      throw new UsageError(`Post ${i + 1} is not a JSON object`);
  return list as Record<string, unknown>[];
}

/**
 * `count` UTC times from a cadence. Days keep the wall clock (20:00 stays 20:00 across a DST
 * change); hours and minutes are exact durations. Without --start the first is the next --at
 * after `now`. A wall time the clocks skip moves forward.
 */
export function cadence(c: Cadence, count: number, now = Temporal.Now.instant()): string[] {
  const m = /^(\d+)(d|h|m)$/.exec(c.every);
  if (!m || Number(m[1]) === 0) throw new UsageError("--every is like 1d, 12h or 30m");
  let date: Temporal.PlainDate;
  let time: Temporal.PlainTime;
  try {
    now.toZonedDateTimeISO(c.zone);
  } catch {
    throw new UsageError(`Unknown timezone: ${c.zone}`);
  }
  try {
    date = c.start
      ? Temporal.PlainDate.from(c.start)
      : now.toZonedDateTimeISO(c.zone).toPlainDate();
    time = Temporal.PlainTime.from((c.at ?? "09:00").padStart(5, "0"));
  } catch {
    throw new UsageError("--start is a date (2026-12-12) and --at a time of day (20:00)");
  }
  let first = date.toPlainDateTime(time);
  if (!c.start)
    while (Temporal.Instant.compare(first.toZonedDateTime(c.zone).toInstant(), now) <= 0)
      first = first.add({ days: 1 });
  const n = Number(m[1]);
  return Array.from({ length: count }, (_, i) =>
    (m[2] === "d"
      ? first.add({ days: n * i }).toZonedDateTime(c.zone)
      : first.toZonedDateTime(c.zone).add(m[2] === "h" ? { hours: n * i } : { minutes: n * i })
    )
      .toInstant()
      .toString(),
  );
}

/** "2026-12-12 20:00" in `zone`. */
export const local = (iso: string, zone: string) =>
  Temporal.Instant.from(iso)
    .toZonedDateTimeISO(zone)
    .toPlainDateTime()
    .toString()
    .slice(0, 16)
    .replace("T", " ");

/** RFC 4180: quoted cells may hold commas, quotes ("") and newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted && ch === '"' && text[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (ch === '"') quoted = !quoted;
    else if (quoted) cell += ch;
    else if (ch === ",") endCell();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else cell += ch;
  }
  if (cell || row.length) endRow();
  return rows;
}

export const toCsv = (rows: string[][]) =>
  rows
    .map((r) => r.map((c) => (/[",\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(","))
    .join("\n");

const isFile = (v: string) => !!v && existsSync(v) && statSync(v).isFile();

/**
 * A CSV as POST /posts/import takes it: local paths in the video, cover and captions columns
 * uploaded (`upload` gives the media id), and with a cadence the rows without a date given one.
 */
export async function prepareCsv(
  text: string,
  upload: (file: string) => Promise<string>,
  plan?: Cadence,
): Promise<string> {
  const table = parseCsv(text.replace(/^﻿/, ""));
  if (!table[0]) table[0] = [];
  const head = table[0];
  const col = (name: string) => head.findIndex((h) => h.trim().toLowerCase() === name);
  const body = table.slice(1).filter((r) => r.some((c) => c.trim()));
  for (const name of ["video", "cover", "captions"]) {
    const c = col(name);
    if (c >= 0)
      for (const r of body)
        if (isFile((r[c] ?? "").trim())) r[c] = await upload((r[c] as string).trim());
  }
  if (plan) {
    const want = (name: string) => (col(name) >= 0 ? col(name) : head.push(name) - 1);
    const [dt, d, t, z] = [col("datetime"), want("date"), want("time"), col("timezone")];
    const open = body.filter((r) => !(r[d] ?? "").trim() && !(dt >= 0 && (r[dt] ?? "").trim()));
    const times = cadence(plan, open.length);
    open.forEach((r, i) => {
      const [day, hm] = local(times[i] as string, plan.zone).split(" ");
      r[d] = day as string;
      r[t] = hm as string;
      if (z >= 0) r[z] = plan.zone;
    });
  }
  return toCsv([head, ...body.map((r) => head.map((_, i) => r[i] ?? ""))]);
}

/** One line per post of a dry run: where, local time, UTC time, channels, problems. */
export const dryRunLine = (
  n: number | string,
  at: string | null | undefined,
  zone: string,
  channels: string[],
  problems: string[],
) =>
  [
    n,
    at ? local(at, zone) : "-",
    at ? `${at.slice(0, 16).replace("T", " ")}Z` : "-",
    channels.join(", ") || "-",
    problems.join("; ") || "ok",
  ].join("\t");
