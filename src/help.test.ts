import { expect, test, vi } from "vitest";

vi.mock("#/operation-bodies.ts", () => ({
  BODIES: {
    "channelSets.save": {
      fields: [
        ["id", "string", 0],
        ["name", "string", 1, "What the set is called"],
      ],
      example: { name: "<name>" },
    },
  },
}));
const { helpFor } = await import("#/help.ts");

test("--help shows the command's own body fields and an example, not the post options", () => {
  const help = helpFor("channel-sets save") ?? "";
  expect(help).toContain("POST /sets");
  expect(help).toContain("Body fields of channel-sets save");
  // required fields first
  expect(help).toMatch(
    / {2}name {2}string {2}required {2}What the set is called\n {2}id {4}string\n/,
  );
  expect(help).toContain(`Example:\n  indrava channel-sets save --data '{"name":"<name>"}'`);
  expect(help).not.toContain("--text, --channel");
  expect(help).toContain("--api-url");
});

test("the commands that compose a post keep the post options", () => {
  expect(helpFor("posts schedule")).toContain("--text, --channel and --media repeat");
  expect(helpFor("posts patch")).not.toContain("--text, --channel");
  expect(helpFor("posts")).toContain("--skip-blocked");
});
