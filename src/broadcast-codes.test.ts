import { expect, test } from "vitest";
import { parse } from "#/args.ts";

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

test("servers set-code --csv: --yes reaches the command in any position, --set and --only-missing parse", () => {
  for (const argv of [
    ["servers", "set-code", "--csv", "c.csv", "--yes"],
    ["--yes", "servers", "set-code", "--csv", "c.csv"],
  ])
    expect(parse(argv)).toMatchObject({ verb: "server-codes", csv: "c.csv", yes: true });
  expect(
    parse([
      "servers",
      "set-code",
      "--from",
      "{server.name|slug}",
      "--only-missing",
      "--set",
      "a=x1",
      "--set",
      "b=none",
    ]),
  ).toMatchObject({ onlyMissing: true, set: { a: "X1", b: null }, yes: false });
});
