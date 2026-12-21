import { describe, expect, it } from "vitest";
import { cadence, parseCsv, prepareCsv, readBodies } from "#/import.ts";

const ny = { zone: "America/New_York", at: "20:00", start: "2027-03-13" };

describe("cadence", () => {
  it("days keep 20:00 across the spring DST change", () => {
    expect(cadence({ ...ny, every: "1d" }, 2)).toEqual([
      "2027-03-14T01:00:00Z", // EST, UTC-5
      "2027-03-15T00:00:00Z", // EDT, UTC-4
    ]);
  });
  it("hours are exact durations", () => {
    expect(cadence({ ...ny, every: "12h" }, 2)).toEqual([
      "2027-03-14T01:00:00Z",
      "2027-03-14T13:00:00Z",
    ]);
  });
  it("without --start the first is the next --at from now", () => {
    const now = Temporal.Instant.from("2027-03-13T02:00:00Z"); // 21:00 on the 12th in New York
    expect(cadence({ zone: ny.zone, at: "20:00", every: "1d" }, 1, now)).toEqual([
      "2027-03-14T01:00:00Z",
    ]);
  });
  it("refuses a bad step or zone", () => {
    expect(() => cadence({ ...ny, every: "1w" }, 1)).toThrow("--every");
    expect(() => cadence({ ...ny, zone: "Mars/Base", every: "1d" }, 1)).toThrow("Unknown timezone");
  });
});

describe("readBodies", () => {
  it("reads a JSON array, NDJSON, and leaves a CSV alone", () => {
    expect(readBodies('[{"a":1},{"b":2}]')).toEqual([{ a: 1 }, { b: 2 }]);
    expect(readBodies('{"a":1}\n\n{"b":2}\n')).toEqual([{ a: 1 }, { b: 2 }]);
    expect(readBodies("text,date\nhi,")).toBeUndefined();
    expect(() => readBodies('{"a":1}\n{nope')).toThrow("Line 2");
    expect(() => readBodies("[1]")).toThrow("Post 1");
  });
});

describe("prepareCsv", () => {
  it("uploads local paths, keeps copy.* columns and dates the rows without one", async () => {
    const file = new URL(import.meta.url).pathname;
    const csv = [
      "copy.headline,copy.body,video,cover,date",
      `"Big, news","Line 1\nLine 2",${file},m_cover,`,
      "H2,B2,m_vid,,2027-01-01 10:00",
    ].join("\n");
    const out = parseCsv(await prepareCsv(csv, async () => "m_uploaded", { ...ny, every: "1d" }));
    expect(out).toEqual([
      ["copy.headline", "copy.body", "video", "cover", "date", "time"],
      ["Big, news", "Line 1\nLine 2", "m_uploaded", "m_cover", "2027-03-13", "20:00"],
      ["H2", "B2", "m_vid", "", "2027-01-01 10:00", ""],
    ]);
  });
});
