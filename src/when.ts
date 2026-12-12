// --at in local time: "2026-12-12 20:00" or "20:00" with --date, read in --timezone or the
// workspace's zone. Temporal is a global in Node 26.

/** A time with Z or an offset needs no zone. */
export const hasOffset = (at: string) => /(Z|[+-]\d\d:?\d\d)$/i.test(at.trim());

/** --at, --date and --timezone as given; `at` without an offset is a wall-clock time. */
export type When = { at: string; date?: string; zone?: string };

/** The UTC ISO time of `w`, its wall clock read in `w.zone ?? zone`. Throws a message for a person. */
export function resolveAt(w: When, zone: string): string {
  const at = w.at.trim();
  if (hasOffset(at)) {
    if (w.date) throw new Error("--date goes with a time without an offset, e.g. --at 20:00");
    const ms = Date.parse(at);
    if (Number.isNaN(ms)) throw new Error(`--at is not a time: ${w.at}`);
    return new Date(ms).toISOString();
  }
  const tz = w.zone ?? zone;
  let wall: Temporal.PlainDateTime;
  try {
    Temporal.Now.instant().toZonedDateTimeISO(tz);
  } catch {
    throw new Error(`Unknown timezone: ${tz}`);
  }
  try {
    if (w.date) {
      if (!/^\d{1,2}:\d\d(:\d\d)?$/.test(at))
        throw new Error("with --date, --at is a time of day, e.g. --at 20:00");
      wall = Temporal.PlainDate.from(w.date).toPlainDateTime(
        Temporal.PlainTime.from(at.padStart(5, "0")),
      );
    } else wall = Temporal.PlainDateTime.from(at.replace(" ", "T"));
  } catch (e) {
    const msg = (e as Error).message;
    throw new Error(msg.startsWith("with --date") ? msg : `--at is not a time: ${w.at}`);
  }
  // a time the clocks skip (spring forward) is refused; a repeated one (fall back) is the first
  const zoned = wall.toZonedDateTime(tz, { disambiguation: "earlier" });
  if (!zoned.toPlainDateTime().equals(wall))
    throw new Error(
      `${wall.toString().replace("T", " ").slice(0, 16)} does not exist in ${tz} (the clocks skip it)`,
    );
  return new Date(zoned.epochMilliseconds).toISOString();
}

/** "2026-12-12 20:00 EST (2026-12-13 01:00Z)": a UTC time in the workspace zone, then in UTC. */
export function showAt(iso: string, zone: string): string {
  const t = Temporal.Instant.from(iso);
  const local = t
    .toZonedDateTimeISO(zone)
    .toPlainDateTime()
    .toString()
    .replace("T", " ")
    .slice(0, 16);
  const abbr =
    new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" })
      .formatToParts(new Date(t.epochMilliseconds))
      .find((p) => p.type === "timeZoneName")?.value ?? zone;
  const utc = t.toString().replace("T", " ").slice(0, 16);
  return `${local} ${abbr} (${utc}Z)`;
}
