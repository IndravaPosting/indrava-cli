import { expect, test } from "vitest";
import { testGroups } from "#/keys.ts";

const g = (id: string, test: boolean) => ({ id, name: id.toUpperCase(), test });

test("--test-only takes the one test group, and refuses none or several unless --group names one", () => {
  expect(testGroups([g("live", false), g("t1", true)], [])).toEqual(["t1"]);
  expect(() => testGroups([g("live", false)], [])).toThrow(/no broadcast group/);
  const two = [g("t1", true), g("t2", true), g("live", false)];
  expect(() => testGroups(two, [])).toThrow(/several test groups/);
  expect(testGroups(two, ["t2"])).toEqual(["t2"]);
  // a live group is never what --test-only locks to
  expect(() => testGroups(two, ["live"])).toThrow(/not a test group/);
});
