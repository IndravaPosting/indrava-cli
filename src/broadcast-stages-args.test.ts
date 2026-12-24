import { expect, test } from "vitest";
import { stagesArgs, withWait } from "#/broadcast-stages-args.ts";

test("--wait takes its seconds or 60, wherever it stands", () => {
  expect(withWait(["stage", "p", "winners", "--wait"])).toEqual([
    "stage",
    "p",
    "winners",
    "--wait=60",
  ]);
  expect(withWait(["stage", "--wait", "120", "p", "winners"])).toEqual([
    "stage",
    "--wait=120",
    "p",
    "winners",
  ]);
  expect(stagesArgs(["stage", "p", "winners", "--wait", "90"])).toMatchObject({ wait: 90 });
  expect(stagesArgs(["stage", "p", "winners", "--wait", "--dry-run"])).toMatchObject({ wait: 60 });
  expect(stagesArgs(["stage", "p", "winners", "--no-wait"])).toMatchObject({ wait: false });
  // unset: the command decides (a terminal waits)
  expect(stagesArgs(["stage", "p", "winners"]).wait).toBeUndefined();
});

test("--wait belongs to stage, and not beside --no-wait", () => {
  expect(() => stagesArgs(["timeline", "p", "--wait"])).toThrow("--wait and --no-wait");
  expect(() => stagesArgs(["stage", "p", "winners", "--wait", "--no-wait"])).toThrow("not both");
});
