// The options of `indrava broadcast timeline|stage|stages reopen` (the command is broadcast-stages.ts).
import { parseArgs } from "node:util";
import { UsageError } from "#/args-error.ts";
import { when } from "#/campaign-args.ts";

export type Stages = {
  verb: "timeline" | "stage" | "reopen";
  post: string;
  /** stage: its name */
  stage?: string;
  file?: string;
  /** an instant (ISO); null: `--ends none` */
  ends?: string | null;
  noWinner?: string;
  /** stage: seconds to wait for every server's final state; false: `--no-wait`; unset: a terminal waits */
  wait?: number | false;
  dryRun: boolean;
  json: boolean;
  apiUrl?: string;
};

const USAGE = `Usage: indrava broadcast timeline <post-id> [-f timeline.yaml | --ends <time> [--tz <zone>]] [--dry-run]
       indrava broadcast stage <post-id> <name> [-f winners.json] [--no-winner <text>] [--wait [seconds] | --no-wait] [--dry-run]
       indrava broadcast stages reopen <post-id> --ends <time> [--tz <zone>] [--dry-run]
       --ends is read in this computer's time zone unless it carries an offset or --tz names one`;

export const isStages = (argv: string[]) =>
  argv[0] === "broadcast" && ["timeline", "stage", "stages"].includes(argv[1] ?? "");

/** argv after `broadcast`. */
export function stagesArgs(argv: string[]): Stages & { name: "broadcast stages" } {
  let parsed: ReturnType<typeof read>;
  try {
    parsed = read(argv);
  } catch (e) {
    throw new UsageError(`${(e as Error).message}\n${USAGE}`);
  }
  const { values: v, positionals } = parsed;
  const [word, ...rest] = positionals;
  const verb = word === "stages" ? rest.shift() : word;
  const [post, stage, ...more] = rest;
  if (
    !(verb === "timeline" || verb === "stage" || verb === "reopen") ||
    (word === "stages") !== (verb === "reopen") ||
    !post ||
    more.length ||
    (verb === "stage") !== !!stage
  )
    throw new UsageError(USAGE);
  if (verb === "reopen" && (!v.ends || v.ends === "none" || v.file))
    throw new UsageError(`stages reopen needs --ends <time>\n${USAGE}`);
  if (verb === "timeline" && v.file && v.ends)
    throw new UsageError(`Give -f (its \`ends\` is the end) or --ends, not both\n${USAGE}`);
  if (v["no-winner"] !== undefined && verb !== "stage")
    throw new UsageError(`--no-winner goes with broadcast stage\n${USAGE}`);
  if (v.ends && verb === "stage") throw new UsageError(`--ends does not go with stage\n${USAGE}`);
  if ((v.wait !== undefined || v["no-wait"]) && verb !== "stage")
    throw new UsageError(`--wait and --no-wait go with broadcast stage\n${USAGE}`);
  if (v.wait !== undefined && v["no-wait"])
    throw new UsageError(`Give --wait or --no-wait, not both\n${USAGE}`);
  if (v["dry-run"] && verb === "timeline" && !v.file && !v.ends)
    throw new UsageError(`broadcast timeline <post-id> alone only shows it\n${USAGE}`);
  return {
    name: "broadcast stages",
    verb,
    post,
    ...(stage && { stage }),
    ...(v.file && { file: v.file }),
    ...(v.ends && { ends: v.ends === "none" ? null : (when(v.ends, v.tz) as string) }),
    ...(v["no-winner"] !== undefined && { noWinner: v["no-winner"] }),
    ...(v["no-wait"] ? { wait: false as const } : v.wait !== undefined && { wait: Number(v.wait) }),
    dryRun: v["dry-run"],
    json: v.json,
    ...(v["api-url"] && { apiUrl: v["api-url"] }),
  };
}
/** `--wait` alone is 60 seconds; `--wait 120` (or `--wait=120`) names them. */
export const withWait = (args: string[]): string[] =>
  args.flatMap((a, i) =>
    a === "--wait"
      ? [/^\d+$/.test(args[i + 1] ?? "") ? `--wait=${args[i + 1]}` : "--wait=60"]
      : /^\d+$/.test(a) && args[i - 1] === "--wait"
        ? []
        : [a],
  );
const read = (args: string[]) =>
  parseArgs({
    args: withWait(args),
    allowPositionals: true,
    options: {
      file: { type: "string", short: "f" },
      ends: { type: "string" },
      tz: { type: "string" },
      "no-winner": { type: "string" },
      wait: { type: "string" },
      "no-wait": { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      "api-url": { type: "string" },
    },
  });
