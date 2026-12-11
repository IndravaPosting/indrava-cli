import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { VERSION } from "#/version.ts";
import { issueLines } from "#/wait.ts";

test("VERSION is package.json's version", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  expect(VERSION).toBe(pkg.version);
});

test("validation issues print as path: message, other data as key: value", () => {
  expect(
    issueLines({
      issues: [
        { path: ["parts", 0, "text"], message: "required" },
        { path: [{ key: "targets" }], message: "too few" },
        { message: "bad body" },
      ],
    }),
  ).toEqual(["parts.0.text: required", "targets: too few", "bad body"]);
  expect(issueLines({ code: "x", limit: 3 })).toEqual(['code: "x"', "limit: 3"]);
  expect(issueLines(undefined)).toEqual([]);
});
