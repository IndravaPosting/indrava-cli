// `indrava codes pattern`, `servers set-code`, `groups set-code`: the code commands that need more than one API call.
import { parseArgs } from "node:util";
import { UsageError } from "#/args-error.ts";

export type CodesTool = {
  name: "codes tool";
  verb: "pattern" | "server-code" | "group-code";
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
};

export const isCodesTool = (argv: string[]) =>
  (argv[0] === "codes" && argv[1] === "pattern") ||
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
      server: { type: "string" },
      group: { type: "string" },
      partner: { type: "string" },
      file: { type: "string" },
      at: { type: "string" },
      timezone: { type: "string" },
      json: { type: "boolean", default: false },
      "api-url": { type: "string" },
    },
  });
