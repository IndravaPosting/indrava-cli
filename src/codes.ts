// indrava codes pattern | servers set-code | groups set-code
import { readFileSync } from "node:fs";
import { UsageError } from "#/args-error.ts";
import type { CodesTool } from "#/codes-args.ts";
import { api } from "#/session.ts";

type Answer = { data: unknown; lines: string[]; code?: number };
type Group = { id: string; name: string };

export async function codesTool(cmd: CodesTool, apiUrl: string): Promise<Answer> {
  if (cmd.verb === "post-table") {
    type Row = {
      serverKey: string | null;
      partnerId: string | null;
      group: string | null;
      code: string | null;
      state: string;
      window: { endsAt: string };
      redemptions: number;
      revenue: number | null;
      currency: string | null;
    };
    const [post, partners] = await Promise.all([
      api<{ codes: Row[] }>(apiUrl, "GET", `/broadcasts/posts/${encodeURIComponent(cmd.target)}`),
      api<{ id: string; key: string }[]>(apiUrl, "GET", "/broadcasts/partners").catch(() => []),
    ]);
    const key = new Map(partners.map((x) => [x.id, x.key]));
    const rows = post.codes.map((c) => [
      c.serverKey ?? "-",
      (c.partnerId && key.get(c.partnerId)) || c.partnerId || "-",
      c.group ?? "-",
      c.code ?? "-",
      c.state,
      c.window.endsAt.slice(0, 16),
      String(c.redemptions),
      c.revenue === null ? "-" : `${(c.revenue / 100).toFixed(2)} ${c.currency ?? ""}`.trim(),
    ]);
    return {
      data: post.codes,
      lines: [
        ["server", "partner", "group", "code", "state", "ends", "redemptions", "revenue"],
        ...rows,
      ].map((r) => r.join("\t")),
    };
  }
  if (cmd.verb === "server-codes") return serverCodes(cmd, apiUrl);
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

type Rendered = {
  serverKey: string;
  name: string;
  old: string | null;
  new: string | null;
  problem: string | null;
  clash: string | null;
  unchanged: boolean;
};

/** servers set-code --from <expression> | --csv <file>: old -> new for each server; saved only with --yes, and only when none is refused. */
async function serverCodes(cmd: CodesTool, apiUrl: string): Promise<Answer> {
  let codes: { serverKey: string; codePrefix: string | null }[] | undefined;
  if (cmd.csv) {
    codes = readFileSync(cmd.csv, "utf8")
      .split(/\r?\n/)
      .map((l) => l.split(",").map((x) => x.trim()))
      .filter((c) => c[0] && c[1] && c[0].toLowerCase() !== "serverkey")
      .map((c) => ({
        serverKey: c[0] as string,
        codePrefix: /^none$/i.test(c[1] as string) ? null : (c[1] as string).toUpperCase(),
      }));
    if (!codes.length) throw new UsageError(`${cmd.csv} has no "serverKey,code" lines`);
  }
  const groups = cmd.group ? await api<Group[]>(apiUrl, "GET", "/broadcasts/groups") : [];
  const g = cmd.group
    ? groups.find((x) => x.id === cmd.group || x.name.toLowerCase() === cmd.group?.toLowerCase())
    : undefined;
  if (cmd.group && !g) throw new UsageError(`No group named ${cmd.group}`);
  const rows = await api<Rendered[]>(apiUrl, "POST", "/broadcasts/servers/codes/render", {
    ...(cmd.from ? { expression: cmd.from } : { codes }),
    ...(g && { groupId: g.id }),
  });
  const refused = rows.filter((r) => r.problem || r.clash || (cmd.from && !r.new));
  const lines = rows.map(
    (r) =>
      `${r.serverKey}\t${r.old ?? "(none)"} -> ${r.new ?? "(none)"}${r.unchanged ? "\t(same)" : ""}${r.problem ? `\tERROR ${r.problem}` : ""}${r.clash ? `\tERROR duplicate: ${r.clash}` : ""}`,
  );
  if (refused.length)
    return {
      data: { servers: rows, saved: false },
      lines: [...lines, `${refused.length} refused: nothing saved`],
      code: 1,
    };
  if (cmd.dryRun)
    return {
      data: { servers: rows, saved: false },
      lines: [...lines, `${rows.length} servers, nothing saved (add --yes)`],
    };
  const todo = rows
    .filter((r) => !r.unchanged)
    .map((r) => ({ serverKey: r.serverKey, codePrefix: r.new }));
  if (todo.length) await api(apiUrl, "PATCH", "/broadcasts/servers", { codes: todo });
  return {
    data: { servers: rows, saved: true },
    lines: [...lines, `${todo.length} code words saved`],
  };
}
