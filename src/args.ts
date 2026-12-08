import { parseArgs } from "node:util";
import { OPERATIONS, type OperationId } from "@indrava/sdk";

export class UsageError extends Error {}

export const USAGE = `indrava <command> [options]

  login                      sign in in the browser (device code)
  login --key                paste an API key instead (or pipe it on stdin)
  logout                     forget the stored credential
  whoami                     the workspace, scopes, plan and timezone of the credential
  commands                   every command, one per API operation
  posts list                 [--status draft|scheduled|published|failed ...] [--limit n]
  posts create               save a draft          --text "..." --channel <id>
  posts schedule             publish at a time     --text "..." --channel <id> --at <ISO time>
  posts publish              publish now           --text "..." --channel <id>
  posts submit <id>          send a draft on its way: for approval where the workspace asks
  posts enqueue <id>         schedule a draft at the next free slot of each channel
  posts delete <id>          delete a post
  media upload <file>        add an image or video; prints the id for --media
  posts import <file.csv>    create many posts     [--mode draft|schedule|queue] [--format ISO|...] [--timezone Zone] [--dry-run] [--batch-key k]
  analytics overview         totals for a period   --from <ISO time> --to <ISO time>
  usage                      the plan, what is used of each limit, API requests per day
  webhooks list|get|create|update|delete|test|deliveries   manage webhook endpoints
  webhooks rotate-secret <id>                 a new signing secret (the old one works 24 h)
  webhooks redeliver <id> <delivery-id>       send a delivery again

  Every API operation is also a command, named after it: "indrava commands" lists them.
    indrava channels list
    indrava media import-url --url https://example.com/a.png
    indrava feeds save --data @feed.json
  Values in the address come first (<id>), every other input is --name value; repeat a
  flag for a list. --data takes the whole input as JSON: text, @file, or - for stdin.

  --text, --channel and --media repeat: several --text make a thread, several --channel
  cross-post, --media attaches files to the first part.
  --idempotency-key <key>  with posts create/schedule/publish: a retry returns the same post
  --json        machine-readable output on stdout (errors as JSON on stderr)
  --api-url     API to talk to (default: $INDRAVA_API_URL, else the one you logged in to, else
                https://api.indrava.net)
  $INDRAVA_API_KEY overrides the stored credential (for CI and agents).

Exit codes: 0 ok, 1 the API refused or failed, 2 bad usage, 3 not signed in.`;

type Common = { json: boolean; apiUrl?: string };
export type Command = Common &
  (
    | { name: "help" | "logout" | "commands" }
    // one API operation; `data` is the --data value, still to be read (text, @file or -)
    | { name: "call"; id: OperationId; input: Record<string, unknown>; data?: string }
    | { name: "media upload"; file: string }
    | { name: "analytics overview"; from: string; to: string }
    | {
        name: "posts import";
        file: string;
        mode?: string;
        format?: string;
        timezone?: string;
        dryRun: boolean;
        batchKey?: string;
      }
    | { name: "login"; key: boolean }
    | { name: "posts list"; status: string[]; limit?: number }
    | {
        name: "posts save";
        action: "draft" | "schedule" | "now";
        text: string[];
        channels: string[];
        media: string[];
        at?: string;
        idempotencyKey?: string;
      }
  );

const ACTIONS = { create: "draft", schedule: "schedule", publish: "now" } as const;
/** Friendlier names for operations whose own name says less. */
const ALIASES: Record<string, OperationId> = {
  whoami: "info.me",
  usage: "usage.get",
  "posts delete": "posts.remove",
  "posts enqueue": "slots.enqueue",
  "posts submit": "approvals.submit",
  "analytics post": "info.postAnalytics",
};
const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const camel = (s: string) => s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
const pathParams = (id: OperationId) =>
  [...OPERATIONS[id].path.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string);

/** Every operation as a command line: `posts get <id>`, with its summary. */
export const COMMANDS = (Object.keys(OPERATIONS) as OperationId[]).map((id) => ({
  id,
  command: [...id.split(".").map(kebab), ...pathParams(id).map((p) => `<${kebab(p)}>`)].join(" "),
  summary: OPERATIONS[id].summary,
}));

/** A flag's value as JSON when it reads as JSON (`3`, `true`, `["a"]`), else as the text it is. */
function value(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Any operation as a command: the words name it, further words fill the address, and
 * `--name value` is every other input. Undefined when the words name no operation.
 */
function generic(argv: string[]): Command | undefined {
  const flagAt = argv.findIndex((a) => a.startsWith("-"));
  const words = flagAt < 0 ? argv : argv.slice(0, flagAt);
  let id: OperationId | undefined;
  let used = 0;
  // longest name first: "approvals settings get" before "approvals settings"
  for (used = Math.min(3, words.length); used > 0 && !id; used--) {
    const name = words.slice(0, used).join(" ");
    id = ALIASES[name] ?? COMMANDS.find((c) => c.id.split(".").map(kebab).join(" ") === name)?.id;
    if (id) break;
  }
  if (!id) return undefined;
  const op = OPERATIONS[id];
  const params = pathParams(id);
  const given = words.slice(used);
  const usage = `Usage: indrava ${[...words.slice(0, used), ...params.map((p) => `<${kebab(p)}>`)].join(" ")}`;
  if (given.length !== params.length) throw new UsageError(usage);
  const input: Record<string, unknown> = Object.fromEntries(params.map((p, i) => [p, given[i]]));
  const common: Common = { json: false };
  let data: string | undefined;
  const flags = flagAt < 0 ? [] : argv.slice(flagAt);
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i] as string;
    if (!flag.startsWith("--")) throw new UsageError(`Unexpected argument: ${flag}`);
    const [name = "", inline] = flag.slice(2).split(/=(.*)/s, 2);
    if (name === "json") {
      common.json = true;
      continue;
    }
    const next = inline ?? flags[++i];
    if (next === undefined) throw new UsageError(`--${name} needs a value`);
    if (name === "api-url") common.apiUrl = next;
    else if (name === "data") data = next;
    else {
      const field = camel(name);
      const inQuery = (op.query as readonly string[]).includes(field);
      // a GET takes nothing but its query: a typo must not be dropped in silence
      if (op.method === "GET" && !inQuery) throw new UsageError(`Unknown option: --${name}`);
      // the query string is text already; a body field keeps its JSON type
      const v = inQuery ? next : value(next);
      input[field] = field in input ? [input[field], v].flat() : v;
    }
  }
  return { ...common, name: "call", id, input, ...(data !== undefined && { data }) };
}

/** Commands with their own options; every other command is `generic`. */
const OWN = [
  "posts list",
  "posts create",
  "posts schedule",
  "posts publish",
  "posts import",
  "media upload",
  "analytics overview",
];

/** Turns argv (without node and the script) into a command, or throws UsageError. */
export function parse(argv: string[]): Command {
  if (argv.includes("--help") || argv.includes("-h"))
    return { name: "help", json: argv.includes("--json") };
  if (!OWN.includes(argv.slice(0, 2).join(" "))) {
    const command = generic(argv);
    if (command) return command;
  }
  let parsed: ReturnType<typeof read>;
  try {
    parsed = read(argv);
  } catch (e) {
    // parseArgs throws on unknown flags and missing values
    throw new UsageError((e as Error).message);
  }
  const { values, positionals } = parsed;
  const common: Common = {
    json: values.json,
    ...(values["api-url"] && { apiUrl: values["api-url"] }),
  };
  const [group, verb, arg, ...rest] = positionals;
  const extra = (n: number) => {
    if (positionals.length > n) throw new UsageError(`Unexpected argument: ${positionals[n]}`);
  };

  if (values.help || !group || group === "help") return { ...common, name: "help" };
  if (group === "login" || group === "logout") {
    extra(1);
    return group === "login"
      ? { ...common, name: "login", key: values.key }
      : { ...common, name: "logout" };
  }
  if (group === "commands") {
    extra(1);
    return { ...common, name: "commands" };
  }
  if (group === "media" && verb === "upload") {
    if (!arg || rest.length) throw new UsageError("Usage: indrava media upload <file>");
    return { ...common, name: "media upload", file: arg };
  }
  if (group === "analytics" && verb === "overview") {
    extra(2);
    const { from, to } = values;
    if (!from || !to || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to)))
      throw new UsageError("--from and --to are required times, e.g. --from 2027-01-01");
    return {
      ...common,
      name: "analytics overview",
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
    };
  }
  if (group === "posts" && verb === "import") {
    if (!arg || rest.length) throw new UsageError("Usage: indrava posts import <file.csv>");
    return {
      ...common,
      name: "posts import",
      file: arg,
      dryRun: values["dry-run"],
      ...(values.mode && { mode: values.mode }),
      ...(values.format && { format: values.format }),
      ...(values.timezone && { timezone: values.timezone }),
      ...(values["batch-key"] && { batchKey: values["batch-key"] }),
    };
  }
  if (group === "posts" && verb === "list") {
    extra(2);
    const limit = values.limit === undefined ? undefined : Number(values.limit);
    if (limit !== undefined && !(Number.isInteger(limit) && limit >= 1 && limit <= 500))
      throw new UsageError("--limit must be a whole number from 1 to 500");
    return { ...common, name: "posts list", status: values.status, ...(limit && { limit }) };
  }
  if (group === "posts" && verb && verb in ACTIONS) {
    extra(2);
    const action = ACTIONS[verb as keyof typeof ACTIONS];
    if (!values.text.length) throw new UsageError("--text is required");
    // a draft may wait for its channels; anything that publishes needs them now
    if (action !== "draft" && !values.channel.length) throw new UsageError("--channel is required");
    if (action === "schedule") {
      if (!values.at) throw new UsageError("--at is required, e.g. --at 2027-01-31T09:00:00Z");
      if (Number.isNaN(Date.parse(values.at)))
        throw new UsageError(`--at is not a time: ${values.at}`);
    } else if (values.at) throw new UsageError(`--at only goes with "posts schedule"`);
    return {
      ...common,
      name: "posts save",
      action,
      text: values.text,
      channels: values.channel,
      media: values.media,
      ...(values.at && { at: new Date(values.at).toISOString() }),
      ...(values["idempotency-key"] && { idempotencyKey: values["idempotency-key"] }),
    };
  }
  throw new UsageError(`Unknown command: ${positionals.join(" ")}`);
}

const read = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
      key: { type: "boolean", default: false },
      "api-url": { type: "string" },
      text: { type: "string", multiple: true, default: [] },
      channel: { type: "string", multiple: true, default: [] },
      media: { type: "string", multiple: true, default: [] },
      "idempotency-key": { type: "string" },
      status: { type: "string", multiple: true, default: [] },
      at: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      limit: { type: "string" },
      mode: { type: "string" },
      format: { type: "string" },
      timezone: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      "batch-key": { type: "string" },
    },
  });
