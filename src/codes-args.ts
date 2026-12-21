// `indrava codes pattern`, `servers set-code` (one, or many with --from/--csv), `groups set-code`: the code commands that need more than one API call.
import { parseArgs } from "node:util";
import { UsageError } from "#/args-error.ts";

export type CodesTool = {
  name: "codes tool";
  verb: "pattern" | "server-code" | "server-codes" | "group-code" | "post-table";
  /** the pattern, the server key or the group's name or id */
  target: string;
  /** the token to set; null clears it */
  code?: string | null;
  server?: string;
  group?: string;
  partner?: string;
  file?: string;
  at?: string;
  timezone?: string;
  json: boolean;
  apiUrl?: string;
  dryRun?: boolean;
  yes?: boolean;
  /** servers set-code --from: the expression rendered per server */
  from?: string;
  /** servers set-code --csv: a file of `serverKey,code` lines */
  csv?: string;
  onlyMissing?: boolean;
  /** servers set-code --set key=CODE (repeatable); the code null clears */
  set?: Record<string, string | null>;
};

export const isCodesTool = (argv: string[]) =>
  (argv[0] === "codes" && argv[1] === "pattern") ||
  // codes list --post <id> --table: one post's codes, a server to a line
  (argv[0] === "codes" &&
    argv[1] === "list" &&
    argv.includes("--table") &&
    argv.some((a) => a === "--post" || a.startsWith("--post="))) ||
  (["servers", "groups"].includes(argv[0] ?? "") && argv[1] === "set-code");

export function codesArgs(argv: string[]): CodesTool {
  let parsed: ReturnType<typeof read>;
  try {
    parsed = read(argv.slice(2));
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  const { values: v, positionals: p } = parsed;
  const common = {
    name: "codes tool" as const,
    json: v.json,
    ...(v["api-url"] && { apiUrl: v["api-url"] }),
  };
  if (argv[1] === "list") {
    if (p.length || !v.post)
      throw new UsageError("Usage: indrava codes list --post <post-id> --table");
    return { ...common, verb: "post-table", target: v.post };
  }
  if (argv[0] === "codes") {
    if (p.length !== 1)
      throw new UsageError(
        'Usage: indrava codes pattern "<pattern>" [--server <key>] [--group <name>] [--partner <key>] [--file <name>] [--at <date>] [--timezone <zone>]',
      );
    return {
      ...common,
      verb: "pattern",
      target: p[0] as string,
      ...(v.server && { server: v.server }),
      ...(v.group && { group: v.group }),
      ...(v.partner && { partner: v.partner }),
      ...(v.file && { file: v.file }),
      ...(v.at && { at: v.at }),
      ...(v.timezone && { timezone: v.timezone }),
    };
  }
  if (argv[0] === "servers" && (v.from || v.csv || v.set?.length)) {
    if (p.length || (v.from && v.csv) || (v["only-missing"] && !v.from))
      throw new UsageError(
        'Usage: indrava servers set-code (--from "<expression>" [--group <name>] [--only-missing] | --csv <file>) [--set <serverKey>=<CODE>]... [--dry-run | --yes] [--json]',
      );
    const set: Record<string, string | null> = {};
    for (const s of v.set ?? []) {
      const [key, word = ""] = s.split("=");
      if (!key || !word) throw new UsageError(`--set ${s}: write it as <serverKey>=<CODE>`);
      set[key] = /^none$/i.test(word) ? null : word.toUpperCase();
    }
    return {
      ...common,
      verb: "server-codes",
      target: "",
      ...(v.from && { from: v.from }),
      ...(v.csv && { csv: v.csv }),
      ...(v.group && { group: v.group }),
      // --yes may be a global flag, taken off before this runs: codesTool decides
      dryRun: v["dry-run"],
      yes: v.yes,
      ...(v["only-missing"] && { onlyMissing: true }),
      ...(v.set?.length && { set }),
    };
  }
  const what = argv[0] === "servers" ? "<server-key>" : "<group name or id>";
  if (p.length !== 2)
    throw new UsageError(
      `Usage: indrava ${argv[0]} set-code ${what} <CODE|none> (letters and digits, 12 at most; none clears it)`,
    );
  const code = (p[1] as string).toUpperCase();
  if (code !== "NONE" && !/^[A-Z0-9]{1,12}$/.test(code))
    throw new UsageError("A code token is 1 to 12 letters and digits");
  return {
    ...common,
    verb: argv[0] === "servers" ? "server-code" : "group-code",
    target: p[0] as string,
    code: code === "NONE" ? null : code,
  };
}

const read = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      post: { type: "string" },
      table: { type: "boolean", default: false },
      server: { type: "string" },
      group: { type: "string" },
      partner: { type: "string" },
      file: { type: "string" },
      at: { type: "string" },
      timezone: { type: "string" },
      from: { type: "string" },
      csv: { type: "string" },
      set: { type: "string", multiple: true },
      "only-missing": { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      "api-url": { type: "string" },
    },
  });
