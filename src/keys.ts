// `indrava keys create --test-only`: lock the new key to the workspace's test group.
import { UsageError } from "#/args-error.ts";
import { api } from "#/session.ts";

type Group = { id: string; name: string; test: boolean };

/** The groups a `--test-only` key is locked to: the one test group, or the test groups `--group` names. */
export function testGroups(groups: Group[], named: string[]): string[] {
  const tests = groups.filter((g) => g.test);
  const list = tests.map((g) => `  ${g.id}  ${g.name}`).join("\n");
  if (!tests.length)
    throw new UsageError("--test-only: no broadcast group is flagged as a test group");
  // a short id from a table (8 or more characters) names the one test group it starts
  const whole = named.map((n) => {
    const hit = tests.filter((g) => g.id === n || (n.length >= 8 && g.id.startsWith(n)));
    return hit.length === 1 ? hit[0]?.id : undefined;
  });
  const stray = named.filter((_, i) => !whole[i]);
  if (stray.length)
    throw new UsageError(
      `--test-only: ${stray.join(", ")} is not a test group. Test groups:\n${list}`,
    );
  if (named.length) return whole as string[];
  if (tests.length > 1)
    throw new UsageError(`--test-only: several test groups, name one with --group <id>:\n${list}`);
  return tests.map((g) => g.id);
}

/** The body of `keys create` with `testOnly` turned into `groupIds`. */
export async function testOnly(apiUrl: string, input: Record<string, unknown>) {
  const { testOnly: _, ...rest } = input;
  const groups = await api<Group[]>(apiUrl, "GET", "/broadcasts/groups");
  return { ...rest, groupIds: testGroups(groups, (rest.groupIds as string[] | undefined) ?? []) };
}
