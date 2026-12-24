import { pingCheckLine, pingCheckOf } from "@indrava/sdk";
import { expect, test } from "vitest";
import { dryRunLines, renderStatus } from "#/campaign.ts";
import { campaignArgs } from "#/campaign-args.ts";

const dry = { dryRun: true, name: "giveaway", startsAt: "2026-12-24T23:00:00Z", preview: null };

test("a dry run says who is left out, who it goes to alone, who each group posts as and each warning", () => {
  const out = dryRunLines(
    {
      ...dry,
      exclude: [{ server: "0nh87m4r1z", name: "FlipFlip" }],
      only: [{ server: "k2", name: "Wolves" }],
      identity: [
        { group: "Partners", username: "Crossly", avatarUrl: "https://x.test/a.png", test: false },
        { group: "Partners test", username: null, avatarUrl: null, test: true },
      ],
      warnings: [{ code: "group_no_identity", message: "Partners test has no username" }],
    },
    "UTC",
    ["PLAN"],
  );
  expect(out).toContain("EXCLUDE 0nh87m4r1z FlipFlip");
  expect(out).toContain("ONLY k2 Wolves");
  expect(out).toContain("POSTS AS Crossly avatar https://x.test/a.png (Partners)");
  expect(out).toContain(
    "POSTS AS each webhook's own name avatar each webhook's own (Partners test, test)",
  );
  expect(out).toContain("WARNING Partners test has no username");
});

const ping = (partnerId: string, partner: string, status: string) => ({
  part: "main",
  partnerId,
  partner,
  roles: [{ name: "main", id: `r-${partnerId}`, status }],
  here: false,
  everyone: false,
});

test("one PINGS line: who is verified, who could not be and why", () => {
  const check = pingCheckOf(
    [
      ping("a", "Alpha", "ok"),
      ping("b", "Bravo", "unknown"),
      ping("c", "Charlie", "ok"),
      // pings nobody: nothing to verify
      { ...ping("d", "Delta", "ok"), roles: [] },
    ],
    [
      { id: "a", name: "Alpha", roleCheck: { "r-a": { status: "ok" } } },
      { id: "b", name: "Bravo", roleCheck: { "r-b": { status: "unknown", why: "no bot" } } },
      // Charlie's role was never checked: unverified too, whatever the plan row says
      { id: "c", name: "Charlie" },
    ],
  );
  expect(check.verified).toEqual([{ partnerId: "a", name: "Alpha" }]);
  expect(check.unverified.map((u) => u.why)).toEqual(["no bot", "never checked"]);
  expect(pingCheckLine(check)).toEqual([
    "PINGS verified 1 partner, could not verify 2: Bravo, Charlie (no bot; never checked)",
  ]);
  expect(pingCheckLine({ verified: [], unverified: [] })).toEqual([]);
  // a campaign without a file plan prints the server's check
  expect(dryRunLines({ ...dry, pingCheck: check }, "UTC")).toContain(pingCheckLine(check)[0]);
  expect(dryRunLines({ ...dry, pingCheck: check }, "UTC", ["PLAN"])).not.toContain(
    pingCheckLine(check)[0],
  );
});

test("status prints a PING MISMATCH line per server and the servers left out", () => {
  const out = renderStatus({
    name: "giveaway",
    state: "live",
    pingMismatches: [
      { serverKey: "k1", name: "FlipFlip", expected: ["main=123"], actual: ["everyone"] },
      { serverKey: "k2", expected: [], actual: ["main=9"] },
    ],
    excluded: [{ serverKey: "k3", name: "Wolves", reason: "excluded_by_campaign" }],
  });
  expect(out).toContain("PING MISMATCH k1 FlipFlip: expected main=123 got everyone");
  expect(out).toContain("PING MISMATCH k2: expected nobody got main=9");
  expect(out).toContain("EXCLUDED k3 Wolves (excluded_by_campaign)");
});

test("create and edit take --exclude, --only and --include", () => {
  const c = campaignArgs(["campaign", "create", "-f", "x.yaml", "--exclude", "a,b"]);
  expect(c.o.exclude).toBe("a,b");
  const e = campaignArgs(["campaign", "edit", "c1", "--only", "a", "--include", "b"]);
  expect([e.o.only, e.o.include]).toEqual(["a", "b"]);
});
