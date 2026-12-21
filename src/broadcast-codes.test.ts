import { expect, test } from "vitest";
import { parse } from "#/args.ts";
import { codeLines, planJson, type Suggested } from "#/broadcast-codes.ts";

const s: Suggested = {
  serverKey: "wolves",
  partnerKeys: ["acme"],
  code: "WOLVES1226",
  window: { startsAt: "2026-12-21T09:00:00Z", endsAt: "2027-01-20T09:00:00Z" },
  timezone: "Europe/Berlin",
  fallback: true,
  discount: { type: "percent", value: 20 },
  problems: [{ code: "name_code", message: "no code word", level: "warn" }],
  provider: { id: "p1", name: "Crossly codes", duplicates: ["p2"] },
};

test("the code line carries the zone and FALLBACK; a warning stays a warning", () => {
  const { lines, problems } = codeLines([s]);
  expect(lines[0]).toBe("PROVIDER\tCrossly codes\tp1");
  expect(lines[1]).toContain("Europe/Berlin");
  expect(lines[1]).toContain("FALLBACK");
  expect(problems.map((p) => p.severity)).toEqual(["warn", "warn"]);
});

test("plan --json problems have level, code, partner, part, message", () => {
  const { problems } = codeLines([s]);
  const j = planJson({ servers: [], codes: [s], problems }, [{ id: "main" }], "{server.code}");
  expect(j.codes[0]).toMatchObject({
    suggested: "WOLVES1226",
    pattern: "{server.code}",
    fallback: true,
  });
  expect(j.codes[0]?.window.zone).toBe("Europe/Berlin");
  expect(j.problems[0]).toMatchObject({ level: "warn", partner: "acme", part: null });
});

test("--open, keys request-scope and codes list --post --table parse", () => {
  expect(parse(["broadcast", "send", "-f", "x.yaml", "--open"])).toMatchObject({ open: true });
  expect(parse(["keys", "request-scope", "codes:manage"])).toMatchObject({
    id: "info.requestScopes",
    input: { scopes: ["codes:manage"] },
  });
  expect(parse(["codes", "list", "--post", "p1", "--table"])).toMatchObject({
    verb: "post-table",
    target: "p1",
  });
});
