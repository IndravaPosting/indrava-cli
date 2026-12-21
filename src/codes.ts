// indrava codes pattern | servers set-code | groups set-code
import { UsageError } from "#/args-error.ts";
import type { CodesTool } from "#/codes-args.ts";
import { api } from "#/session.ts";

type Answer = { data: unknown; lines: string[]; code?: number };
type Group = { id: string; name: string };

export async function codesTool(cmd: CodesTool, apiUrl: string): Promise<Answer> {
  if (cmd.verb === "server-code") {
    await api(apiUrl, "PATCH", `/broadcasts/servers/${encodeURIComponent(cmd.target)}`, {
      codePrefix: cmd.code,
    });
    return {
      data: { server: cmd.target, code: cmd.code },
      lines: [`${cmd.target}: ${cmd.code ? `code ${cmd.code}` : "code cleared"}`],
    };
  }
  const named = async (name: string) => {
    const groups = await api<Group[]>(apiUrl, "GET", "/broadcasts/groups");
    const found = groups.filter(
      (g) => g.id === name || g.name.toLowerCase() === name.toLowerCase(),
    );
    if (found.length !== 1)
      throw new UsageError(
        found.length
          ? `Several groups are named ${name}: use the id`
          : `No group named ${name} (groups: ${groups.map((g) => g.name).join(", ")})`,
      );
    return found[0] as Group;
  };
  if (cmd.verb === "group-code") {
    const g = await named(cmd.target);
    await api(apiUrl, "PATCH", `/broadcasts/groups/${g.id}`, { codePrefix: cmd.code });
    return {
      data: { group: g.name, code: cmd.code },
      lines: [`${g.name}: ${cmd.code ? `code ${cmd.code}` : "code cleared"}`],
    };
  }
  type Verdict = { ok: boolean; length: number; maxLength: number; charset: string };
  const r = await api<{
    code: string;
    variables: Record<string, string>;
    problem?: string;
    verdict?: Verdict;
  }>(apiUrl, "POST", "/broadcasts/codes/pattern", {
    pattern: cmd.target,
    ...(cmd.server && { serverKey: cmd.server }),
    ...(cmd.group && { groupId: (await named(cmd.group)).id }),
    ...(cmd.partner && { partnerKey: cmd.partner }),
    ...(cmd.file && { fileName: cmd.file }),
    ...(cmd.at && { at: cmd.at }),
    ...(cmd.timezone && { timezone: cmd.timezone }),
  });
  if (r.problem) return { data: r, lines: [`ERROR\t${r.problem}`], code: 1 };
  return {
    data: r,
    lines: [
      r.code,
      ...Object.entries(r.variables).map(([k, x]) => `  {${k}}\t${x}`),
      ...(r.verdict
        ? [
            `${r.verdict.ok ? "OK" : "TOO LONG"}\t${r.verdict.length} of ${r.verdict.maxLength} characters, ${r.verdict.charset}`,
          ]
        : []),
    ],
    ...(r.verdict && !r.verdict.ok && { code: 1 }),
  };
}
