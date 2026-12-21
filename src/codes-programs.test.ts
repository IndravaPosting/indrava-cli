import { expect, test } from "vitest";
import { codesProgramsArgs, isCodesPrograms } from "#/codes-programs-args.ts";

test("codes programs and provider-test parse, and a wrong shape is a usage error", () => {
  expect(isCodesPrograms(["codes", "programs", "list"])).toBe(true);
  expect(isCodesPrograms(["codes", "list"])).toBe(false);
  expect(codesProgramsArgs(["codes", "programs", "list"])).toMatchObject({ verb: "list" });
  expect(codesProgramsArgs(["codes", "programs", "set", "giveaway", "-f", "p.json"])).toMatchObject(
    { verb: "set", target: "giveaway", file: "p.json" },
  );
  expect(
    codesProgramsArgs(["codes", "provider-test", "Crossly codes", "-f", "x.yaml", "--server", "k"]),
  ).toMatchObject({ verb: "provider-test", target: "Crossly codes", server: "k" });
  expect(() => codesProgramsArgs(["codes", "programs", "set", "giveaway"])).toThrow();
  expect(() => codesProgramsArgs(["codes", "programs", "get"])).toThrow();
  expect(() => codesProgramsArgs(["codes", "programs", "list", "x"])).toThrow();
});
