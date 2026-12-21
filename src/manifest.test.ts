import { expect, test } from "vitest";
import { parse } from "#/args.ts";
import { UsageError } from "#/args-error.ts";
import { codesArgs } from "#/codes-args.ts";

test("broadcast and unsend options", () => {
  expect(parse(["broadcast", "send", "-f", "x.yaml", "--test", "--var", "a=b=c"])).toMatchObject({
    name: "broadcast",
    verb: "send",
    file: "x.yaml",
    test: true,
    vars: { a: "b=c" },
  });
  expect(parse(["broadcast", "export", "p1"])).toMatchObject({ verb: "export", post: "p1" });
  expect(() => parse(["broadcast", "diff", "-f", "x.yaml"])).toThrow(UsageError);
  expect(() => parse(["broadcast", "send"])).toThrow(UsageError);
  expect(
    parse(["posts", "unsend", "p1", "--partner", "a,b", "--part", "2", "--yes"]),
  ).toMatchObject({ name: "posts unsend", id: "p1", partners: ["a", "b"], part: 2, yes: true });
  expect(() => parse(["posts", "unsend", "p1", "--part", "0"])).toThrow(UsageError);
});

test("servers set-code and codes pattern take their words", () => {
  expect(codesArgs(["servers", "set-code", "wolves", "wolves"])).toMatchObject({
    verb: "server-code",
    code: "WOLVES",
  });
  expect(codesArgs(["groups", "set-code", "Crossly VIP", "none"])).toMatchObject({ code: null });
  expect(() => codesArgs(["servers", "set-code", "wolves"])).toThrow(UsageError);
  expect(codesArgs(["servers", "set-code", "--from", "{server.name}", "--yes"])).toMatchObject({
    verb: "server-codes",
    from: "{server.name}",
    dryRun: false,
  });
  expect(codesArgs(["servers", "set-code", "--csv", "c.csv"])).toMatchObject({
    dryRun: false,
    yes: false,
  });
  expect(parse(["codes", "pattern", "{yy}", "--server", "w"])).toMatchObject({
    name: "codes tool",
    server: "w",
  });
});
