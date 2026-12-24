import { parseArgs } from "node:util";
import { UsageError } from "#/args-error.ts";
import type { Command } from "#/args-types.ts";

const USAGE = `Usage: indrava channel-sets add|remove <set> <channel-id> ... [--template-from <channel-id>] [--apply-to-scheduled] [--dry-run]
       indrava channel-sets delete <set> [--dry-run]`;
const DEFAULTS_USAGE = `Usage: indrava channel-sets template <set> [--from <channel-id> | --file tpl.json|yaml | --clear] [--provider <platform>] [--dry-run]
       indrava channel-sets announce <set> <destination-id> ... | none [--dry-run]
       indrava clients announce <client> <destination-id> ... | none [--dry-run]`;
const CONNECT_FLAGS = { "--add-to-set": "addToSet", "--template-from": "templateFrom" } as const;

const isFlag = (arg: string, flag: string) => arg === flag || arg.startsWith(`${flag}=`);

/**
 * Whether the command is read here: `channel-sets add|remove <set> <channel…>`, `delete <set>`, the bare
 * `--apply-to-scheduled` of `channel-sets save`, `--add-to-set`/`--template-from` of
 * `channels connect --invite`, and the defaults: `channel-sets template|announce`, `clients announce`.
 */
export function isChannelSets(argv: string[]): boolean {
  if (argv[0] === "clients") return argv[1] === "announce";
  if (argv[0] === "channel-sets" && (argv[1] === "template" || argv[1] === "announce")) return true;
  if (argv[0] === "channels" && argv[1] === "connect")
    return argv.some((a) => Object.keys(CONNECT_FLAGS).some((f) => isFlag(a, f)));
  if (argv[0] !== "channel-sets") return false;
  if (argv[1] === "save") return argv.includes("--apply-to-scheduled");
  return argv[1] === "add" || argv[1] === "remove" || argv[1] === "delete";
}

/** `parse` reads what is left for the commands that already exist. */
export function channelSetsArgs(argv: string[], parse: (argv: string[]) => Command): Command {
  if (argv[0] === "channels" && argv[1] === "connect") {
    const rest: string[] = [];
    const own: { addToSet?: string; templateFrom?: string } = {};
    for (let i = 0; i < argv.length; i++) {
      const arg = argv[i] as string;
      const eq = arg.indexOf("=");
      const flag = (eq < 0 ? arg : arg.slice(0, eq)) as keyof typeof CONNECT_FLAGS;
      if (!(flag in CONNECT_FLAGS)) {
        rest.push(arg);
        continue;
      }
      const value = eq < 0 ? argv[++i] : arg.slice(eq + 1);
      if (!value || value.startsWith("-")) throw new UsageError(`${flag} needs a value`);
      own[CONNECT_FLAGS[flag]] = value;
    }
    const cmd = parse(rest);
    if (cmd.name !== "channels connect" || !cmd.invite)
      throw new UsageError(
        "--add-to-set and --template-from go with: indrava channels connect <provider> --invite",
      );
    return { ...cmd, ...own };
  }
  if (argv[1] === "template" || argv[1] === "announce") return defaultsArgs(argv);
  // the generic command takes --flag value: the bare switch is read here
  if (argv[1] === "save")
    return parse(argv.map((a) => (a === "--apply-to-scheduled" ? "--apply-to-scheduled=true" : a)));
  let parsed: ReturnType<typeof read>;
  try {
    parsed = read(argv.slice(2));
  } catch (e) {
    throw new UsageError(`${(e as Error).message}\n${USAGE}`);
  }
  const { values, positionals } = parsed;
  const [set, ...channels] = positionals;
  // `remove <set>` alone used to delete the set: it still does, but only after a yes (channel-sets.ts)
  const whole = argv[1] === "delete" || (argv[1] === "remove" && !channels.length);
  if (!set || (whole ? argv[1] === "delete" && channels.length : !channels.length))
    throw new UsageError(USAGE);
  if (whole && (values["template-from"] || values["apply-to-scheduled"]))
    throw new UsageError(`Deleting a set takes no other flag than --dry-run\n${USAGE}`);
  if (argv[1] === "remove" && values["template-from"])
    throw new UsageError("--template-from goes with channel-sets add");
  return {
    name: "channel-sets",
    verb: whole ? "delete" : argv[1] === "remove" ? "remove" : "add",
    ...(whole && argv[1] === "remove" && { confirm: true }),
    set,
    // a,b and a b both name two channels
    channels: channels.flatMap((c) => c.split(",")).filter(Boolean),
    applyToScheduled: values["apply-to-scheduled"],
    json: values.json,
    ...(values["template-from"] && { templateFrom: values["template-from"] }),
    ...(values["dry-run"] && { dryRun: true }),
    ...(values["api-url"] && { apiUrl: values["api-url"] }),
  };
}

const read = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "apply-to-scheduled": { type: "boolean", default: false },
      "template-from": { type: "string" },
      "api-url": { type: "string" },
    },
  });

/** channel-sets template <set> …, channel-sets announce <set> <destination…|none>, clients announce. */
function defaultsArgs(argv: string[]): Command {
  let parsed: ReturnType<typeof readDefaults>;
  try {
    parsed = readDefaults(argv.slice(2));
  } catch (e) {
    throw new UsageError(`${(e as Error).message}\n${DEFAULTS_USAGE}`);
  }
  const { values, positionals } = parsed;
  const [set, ...rest] = positionals;
  const ids = rest.flatMap((c) => c.split(",")).filter(Boolean);
  const announce = argv[1] === "announce";
  const ways = [values.from, values.file, values.clear].filter(Boolean).length;
  if (
    !set ||
    (announce
      ? !ids.length || ways > 0 || values.provider || (ids.includes("none") && ids.length > 1)
      : ids.length > 0 || ways > 1 || (values.provider && !ways))
  )
    throw new UsageError(DEFAULTS_USAGE);
  return {
    name: "channel-sets",
    verb: announce ? "announce" : "template",
    set,
    channels: ids,
    applyToScheduled: false,
    json: values.json,
    ...(argv[0] === "clients" && { client: true }),
    ...(values.from && { templateFrom: values.from }),
    ...(values.file && { file: values.file }),
    ...(values.provider && { provider: values.provider }),
    ...(values.clear && { clear: true }),
    ...(values["dry-run"] && { dryRun: true }),
    ...(values["api-url"] && { apiUrl: values["api-url"] }),
  };
}

const readDefaults = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      from: { type: "string" },
      file: { type: "string", short: "f" },
      provider: { type: "string" },
      clear: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "api-url": { type: "string" },
    },
  });
