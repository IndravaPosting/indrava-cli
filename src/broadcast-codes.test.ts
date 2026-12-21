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
