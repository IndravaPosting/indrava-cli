import { expect, test } from "vitest";
import { resolveAt, showAt } from "#/when.ts";

const NY = "America/New_York";

test("a local time is read in its zone, DST included", () => {
  expect(resolveAt({ at: "2026-12-12 20:00", zone: NY }, "UTC")).toBe("2026-12-13T01:00:00.000Z");
  expect(resolveAt({ at: "2026-07-04 20:00", zone: NY }, "UTC")).toBe("2026-07-05T00:00:00.000Z");
  expect(resolveAt({ at: "20:00", date: "2026-12-12" }, NY)).toBe("2026-12-13T01:00:00.000Z");
  expect(resolveAt({ at: "9:30", date: "2026-03-08" }, NY)).toBe("2026-03-08T13:30:00.000Z");
  // the workspace zone is the fallback; --timezone wins
  expect(resolveAt({ at: "2026-12-12T20:00" }, "Europe/Berlin")).toBe("2026-12-12T19:00:00.000Z");
  // an offset needs no zone
  expect(resolveAt({ at: "2027-01-31T10:00:00+01:00" }, NY)).toBe("2027-01-31T09:00:00.000Z");
});

test("a skipped time is refused, a repeated one is the first", () => {
  expect(() => resolveAt({ at: "2026-03-08 02:30" }, NY)).toThrow(/does not exist/);
  expect(resolveAt({ at: "2026-11-01 01:30" }, NY)).toBe("2026-11-01T05:30:00.000Z");
});

test("bad input is refused", () => {
  expect(() => resolveAt({ at: "tomorrow" }, NY)).toThrow(/not a time/);
  expect(() => resolveAt({ at: "20:00", zone: "Mars/Base" }, NY)).toThrow(/Unknown timezone/);
  expect(() => resolveAt({ at: "2026-12-12 20:00", date: "2026-12-12" }, NY)).toThrow(
    /time of day/,
  );
});

test("showAt prints the zone's wall clock next to UTC", () => {
  expect(showAt("2026-12-13T01:00:00Z", NY)).toBe("2026-12-12 20:00 EST (2026-12-13 01:00Z)");
  expect(showAt("2026-07-05T00:00:00Z", NY)).toBe("2026-07-04 20:00 EDT (2026-07-05 00:00Z)");
});
