import { parseArgs } from "node:util";
import { hasOffset, resolveAt, type When } from "@indrava/sdk";
import { seconds, UsageError } from "#/args-error.ts";
import {
  ACTIONS,
  ALIASES,
  CODE_FLAGS,
  COMMANDS,
  camel,
  kebab,
  PLATFORMS,
  PRESETS,
  pathParams,
  RENAMED,
  SERVER_DRY_RUN,
  WAIT_HINT,
  WAITS,
} from "#/args-tables.ts";
import type { Command, Common, Wait } from "#/args-types.ts";
import { broadcastArgs, unsendArgs } from "#/broadcast-args.ts";
import { campaignArgs, isCampaign } from "#/campaign-args.ts";
import { codesArgs, isCodesTool } from "#/codes-args.ts";
import { codesProgramsArgs, isCodesPrograms } from "#/codes-programs-args.ts";
import { OPERATIONS, type OperationId } from "#/operations.ts";
import { isPartnerRoles, partnerRolesArgs } from "#/partner-roles-args.ts";
import { USAGE } from "#/usage.ts";

export { UsageError };

/**
 * Help for one command: its lines of the usage (with their continuation lines), the API
 * operations it names, then the shared options. Undefined when nothing matches.
 */
export function helpFor(topic: string): string | undefined {
  const [head = "", options = ""] = USAGE.split("\n\n  --text, --channel");
  const lines = head.split("\n");
  const own: string[] = [];
  lines.forEach((line, i) => {
    if (!line.startsWith(`  ${topic}`)) return;
    own.push(line);
    for (let j = i + 1; lines[j]?.startsWith("                             "); j++)
      own.push(lines[j] as string);
  });
  // an alias (`analytics post`) shows the operation it stands for
  const ops = COMMANDS.filter(
    (c) => c.command === topic || c.command.startsWith(`${topic} `) || c.id === ALIASES[topic],
  ).map((c) => {
    const op = OPERATIONS[c.id];
    const query = op.query.length ? `  [${op.query.map((q) => `--${kebab(q)}`).join(" ")}]` : "";
    return `  ${c.command}  ${op.method} ${op.path}${query}\n      ${c.summary}`;
  });
  if (!own.length && !ops.length) return undefined;
  return [
    `indrava ${topic}`,
    "",
    ...own,
    ...(ops.length ? ["", "API operations:", ...ops] : []),
    "",
    `  --text, --channel${options}`,
  ].join("\n");
}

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
  let name = "";
  for (used = Math.min(3, words.length); used > 0 && !id; used--) {
    name = words.slice(0, used).join(" ");
    id = ALIASES[name] ?? COMMANDS.find((c) => c.id.split(".").map(kebab).join(" ") === name)?.id;
    if (id) break;
  }
  if (!id) return undefined;
  // slots set / queue set-zone --channel <set|ids|words>: every channel at once (PUT /slots)
  if ((id === "slots.set" || id === "queue.setZone") && argv.includes("--channel"))
    id = "slots.setMany";
  // posts patch --status/--campaign/--ids (no id): the same patch on every match (PATCH /posts)
  if (
    id === "posts.patch" &&
    words.length === used &&
    argv.some((a) => /^--(status|campaign|ids)(=|$)/.test(a))
  )
    id = "posts.patchMany";
  const op = OPERATIONS[id];
  const params = pathParams(id);
  const given = words.slice(used);
  // "channels options <channel-id> <field>": the field is a word too
  const words2 =
    id === "channels.fieldOptionsQuery"
      ? [...params, "field"]
      : id === "members.invite"
        ? ["email"]
        : id === "info.requestScopes"
          ? []
          : params;
  const usage = `Usage: indrava ${[...words.slice(0, used), ...words2.map((p) => `<${kebab(p)}>`)].join(" ")}`;
  // keys request-scopes <scope...>: every word is a scope
  if (id === "info.requestScopes") {
    if (!given.length) throw new UsageError(`${usage} <scope...>`);
  } else if (given.length !== words2.length) throw new UsageError(usage);
  const input: Record<string, unknown> = {
    ...PRESETS[name],
    ...Object.fromEntries(words2.map((p, i) => [p, given[i]])),
    ...(id === "info.requestScopes" && { scopes: given }),
  };
  const common: Common = { json: false };
  let data: string | undefined;
  let clientName: string | undefined;
  let wait: Wait | undefined;
  let write: string | undefined;
  let when: Partial<When> | undefined;
  let fields: string[] | undefined;
  const flags = flagAt < 0 ? [] : argv.slice(flagAt);
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i] as string;
    if (flag === "-f") {
      const file = flags[++i];
      if (!file) throw new UsageError("-f needs a file");
      data = `@${file}`;
      continue;
    }
    if (!flag.startsWith("--")) throw new UsageError(`Unexpected argument: ${flag}`);
    const [name = "", inline] = flag.slice(2).split(/=(.*)/s, 2);
    if (name === "json") {
      common.json = true;
      continue;
    }
    if (name === "wait" || name === "wait-inbox") {
      if (!WAITS.has(id)) throw new UsageError(WAIT_HINT);
      wait = { timeout: 600, ...wait, inbox: wait?.inbox || name === "wait-inbox" };
      continue;
    }
    if (name === "timeout" && WAITS.has(id)) {
      const t = inline ?? flags[++i];
      if (t === undefined) throw new UsageError("--timeout needs a value");
      wait = { inbox: false, ...wait, timeout: seconds(t) };
      continue;
    }
    if (id === "broadcasts.codes.export" && name === "csv") {
      input.format = "csv";
      continue;
    }
    if (name === "skip-blocked") {
      input.skipBlocked = inline === undefined ? true : value(inline);
      continue;
    }
    if (id === "members.invite" && (name === "no-send" || name === "upsert")) {
      if (name === "no-send") input.send = false;
      else input.upsert = true;
      continue;
    }
    if (
      id === "members.inviteLinks.create" &&
      (name === "require-approval" || name === "allow-admin")
    ) {
      input[camel(name)] = true;
      continue;
    }
    if (id === "members.invitations.list" && name === "all") {
      input.status = "all";
      continue;
    }
    if (name === "dry-run") {
      if (SERVER_DRY_RUN.has(id)) input.dryRun = true;
      else common.dryRun = true;
      continue;
    }
    const next = inline ?? flags[++i];
    if (next === undefined) throw new UsageError(`--${name} needs a value`);
    if (name === "write" && id === "links.domainSetup") write = next;
    else if (name === "fields" && id === "channels.list")
      fields = next
        .split(",")
        .map((f) => f.trim())
        .filter(Boolean);
    else if (name === "platform" && id === "links.domainSetup")
      input.platform = PLATFORMS[next] ?? next;
    else if (name === "api-url") common.apiUrl = next;
    else if (name === "data") data = next;
    else if (AT_OPS.has(id) && name in AT_FLAGS)
      when = { ...when, [AT_FLAGS[name as keyof typeof AT_FLAGS]]: next };
    else if (
      (id === "members.invite" || id === "members.inviteLinks.create") &&
      INVITE_FLAGS.has(name)
    )
      invite(input, name, next);
    else if ((id === "members.invite" || id === "members.inviteLinks.create") && name === "expires")
      input.expiresInDays =
        next === "never" && id === "members.invite" ? "never" : Math.ceil(seconds(next) / 86_400);
    else if (id === "members.inviteLinks.create" && name === "uses") input.maxUses = Number(next);
    else if (id === "members.inviteLinks.create" && name === "domain")
      input.allowedEmailDomains = [...((input.allowedEmailDomains as string[]) ?? []), next];
    else if (id === "members.inviteLinks.create" && name === "email")
      input.allowedEmails = [...((input.allowedEmails as string[]) ?? []), next];
    else if (id === "members.inviteLinks.create" && name === "sign-in")
      input.allowedSignInMethods = [...((input.allowedSignInMethods as string[]) ?? []), next];
    else if (id === "members.inviteLinks.create" && name === "approval-expires")
      input.joinRequestTtlDays = Math.ceil(seconds(next) / 86_400);
    else if (name === "client") clientName = next;
    else if (name === "channel" && id === "slots.setMany")
      input.channels = [...((input.channels as string[]) ?? []), ...next.split(",")];
    else if (name === "set" && id === "channels.rename") {
      const [key, v] = next.split(/=(.*)/s, 2);
      if (!key || v === undefined) throw new UsageError("--set takes key=value");
      input.defaults = { ...(input.defaults as object), [key]: value(v) };
    } else if (id === "channels.fieldOptionsQuery" && name !== "query") {
      // the form's other values, which a dependent field's options need
      input.settings = { ...(input.settings as object), [name]: next };
    } else {
      const field =
        (id.startsWith("broadcasts.codes.") ? CODE_FLAGS[name] : undefined) ??
        RENAMED[name] ??
        camel(name);
      const inQuery = (op.query as readonly string[]).includes(field);
      // a GET takes nothing but its query: a typo must not be dropped in silence
      if (op.method === "GET" && !inQuery) throw new UsageError(`Unknown option: --${name}`);
      // the query string is text already; a body field keeps its JSON type
      const v = inQuery ? next : value(next);
      // --channels a,b is a list
      const list = name === "channels" ? String(v).split(",").filter(Boolean) : undefined;
      input[field] =
        list ??
        (field in input ? [input[field], v].flat() : field.endsWith("Ids") ? [v].flat() : v);
    }
  }
  if (id === "linkDns.cloudflare" && input.apiToken === undefined) id = "linkDns.domainConnect";
  return {
    ...common,
    name: "call",
    id,
    input,
    ...(data !== undefined && { data }),
    ...(clientName && { clientName }),
    ...(name === "channels defaults" && { mergeDefaults: true }),
    ...(wait && { wait }),
    ...(write && { write }),
    ...(when && { when: atFlags(when) }),
    ...(fields && { fields }),
  };
}

const INVITE_FLAGS = new Set(["access-role", "channel", "channel-set", "client", "role"]);
/**
 * members invite: names or ids, as the API takes them. --channel <name|id|set>[=level] and
 * --client repeat; a role is given as admin or org:admin.
 */
function invite(input: Record<string, unknown>, name: string, v: string): void {
  if (name === "access-role") input.accessRoleId = v;
  else if (name === "channel-set") input.channelSet = v;
  else if (name === "role") input.role = v.startsWith("org:") ? v : `org:${v}`;
  else if (name === "client") input.clientIds = [...((input.clientIds as string[]) ?? []), v];
  else {
    const [channelId, level] = v.split(/=(?=[a-z]+$)/);
    input.channels = [
      ...((input.channels as object[]) ?? []),
      { channelId, ...(level && { level }) },
    ];
  }
}

/** Operations whose --at [--date] [--timezone] become `scheduledAt`. */
const AT_OPS = new Set<OperationId>(["posts.reschedule", "posts.patch"]);
const AT_FLAGS = { at: "at", "scheduled-at": "at", date: "date", timezone: "zone" } as const;
/** --at with --date/--timezone, checked as far as it can be without the workspace's zone. */
function atFlags(w: Partial<When>): When {
  if (!w.at) throw new UsageError("--date and --timezone go with --at");
  try {
    resolveAt(w as When, w.zone ?? "UTC");
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  return w as When;
}

/** posts import --every/--at/--start: a cadence needs --every (zone: --timezone, else the workspace's). */
function cadenceFlags(v: { every?: string; at?: string; start?: string }) {
  if (!v.every) {
    if (v.start || v.at) throw new UsageError("--at and --start go with --every");
    return {};
  }
  return { every: v.every, ...(v.at && { at: v.at }), ...(v.start && { start: v.start }) };
}

/** Commands with their own options; every other command is `generic`. */
const OWN = [
  "posts list",
  "posts create",
  "posts schedule",
  "posts publish",
  "posts preview",
  "posts watch",
  "posts import",
  "media upload",
  "analytics overview",
  "setup links",
];

/** Turns argv (without node and the script) into a command, or throws UsageError. */
export function parse(argv: string[]): Command {
  // --yes goes with any command (only publishing asks)
  if (argv.includes("--yes")) return { ...parse(argv.filter((a) => a !== "--yes")), yes: true };
  if (argv.includes("--help") || argv.includes("-h")) {
    const words = argv.slice(
      0,
      argv.findIndex((a) => a.startsWith("-")),
    );
    return { name: "help", topic: words.join(" ") || undefined, json: argv.includes("--json") };
  }
  if (argv[0] === "connect") return connect(argv.slice(1));
  if (argv[0] === "broadcast") return broadcastArgs(argv.slice(1));
  if (isCodesPrograms(argv)) return codesProgramsArgs(argv);
  if (isCampaign(argv)) return campaignArgs(argv);
  if (isPartnerRoles(argv)) return partnerRolesArgs(argv);
  if (isCodesTool(argv)) return codesArgs(argv);
  if (argv[0] === "posts" && argv[1] === "unsend") return unsendArgs(argv.slice(2));
  if (argv[0] === "channels" && argv[1] === "connect") return connect(argv.slice(2), true);
  if (argv[0] === "--version" || argv[0] === "-v")
    return { name: "version", json: argv.includes("--json") };
  // posts list --data ...: the whole input, through the operation the short command shadows
  // (posts create|schedule|publish take --data themselves)
  const fromFile = argv.includes("-f") || argv.some((a) => a.startsWith("--data"));
  const own = argv.slice(0, 2).join(" ");
  // posts preview <id>: the saved post's preview (GET /posts/{id}/preview), not a dry run
  const byId = own === "posts preview" && argv[2] !== undefined && !argv[2].startsWith("-");
  if (
    !OWN.includes(own) ||
    byId ||
    (fromFile && !(argv[0] === "posts" && (argv[1] ?? "") in ACTIONS))
  ) {
    const command = generic(argv);
    if (command) return command;
  }
  let parsed: ReturnType<typeof read>;
  try {
    parsed = read(argv);
  } catch (e) {
    // parseArgs throws on unknown flags and missing values
    const flag = /'--?([\w-]+)'/.exec((e as Error).message)?.[1];
    const hint = flag && HINTS[flag];
    throw new UsageError(`${(e as Error).message}${hint ? `\n${hint}` : ""}`);
  }
  const { values, positionals } = parsed;
  const common: Common = {
    json: values.json,
    ...(values["api-url"] && { apiUrl: values["api-url"] }),
    ...(values["dry-run"] && { dryRun: true }),
  };
  const [group, verb, arg, ...rest] = positionals;
  const waits =
    group === "posts" && (((verb ?? "") in ACTIONS && verb !== "preview") || verb === "watch");
  if (!waits && (values.wait || values["wait-inbox"] || values.timeout))
    throw new UsageError(WAIT_HINT);
  const data = values.data ?? (values.file && `@${values.file}`);
  if (data && !(group === "posts" && (verb ?? "") in ACTIONS))
    throw new UsageError(
      `"${own}" takes no --data${own === "posts import" ? '; "indrava bulk import --data <json>" does' : ""}`,
    );
  const wait: Wait | undefined =
    values.wait || values["wait-inbox"] || values.timeout || verb === "watch"
      ? { inbox: values["wait-inbox"], timeout: values.timeout ? seconds(values.timeout) : 600 }
      : undefined;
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
  if (group === "commands" || group === "doctor") {
    extra(1);
    return { ...common, name: group };
  }
  if (group === "setup" && verb === "links") {
    extra(2);
    const delay = values.delay === undefined ? undefined : Number(values.delay);
    if (delay !== undefined && !(Number.isInteger(delay) && delay >= 0))
      throw new UsageError("--delay is whole minutes, e.g. --delay 3");
    if (delay !== undefined && !values["first-comment"])
      throw new UsageError("--delay goes with --first-comment");
    return {
      ...common,
      name: "setup links",
      firstComment: values["first-comment"],
      shorten: values.shorten,
      channels: values.channel,
      ...(delay !== undefined && { delay }),
      ...(values["utm-source"] && { utmSource: values["utm-source"] }),
      ...(values["utm-medium"] && { utmMedium: values["utm-medium"] }),
      ...(values.domain && { domain: values.domain }),
    };
  }
  if (group === "media" && verb === "upload") {
    if (!arg || rest.length) throw new UsageError("Usage: indrava media upload <file> [--cache]");
    return { ...common, name: "media upload", file: arg, cache: values.cache };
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
    if (!arg || rest.length)
      throw new UsageError("Usage: indrava posts import <file.csv|file.json|file.ndjson>");
    return {
      ...common,
      name: "posts import",
      file: arg,
      dryRun: values["dry-run"],
      ...(values.mode && { mode: values.mode }),
      ...(values.format && { format: values.format }),
      ...(values.timezone && { timezone: values.timezone }),
      ...(values["batch-key"] && { batchKey: values["batch-key"] }),
      ...cadenceFlags(values),
    };
  }
  if (group === "posts" && verb === "list") {
    extra(2);
    const limit = values.limit === undefined ? undefined : Number(values.limit);
    if (limit !== undefined && !(Number.isInteger(limit) && limit >= 1 && limit <= 500))
      throw new UsageError("--limit must be a whole number from 1 to 500");
    return {
      ...common,
      name: "posts list",
      status: values.status,
      ...(limit && { limit }),
      ...(values.table && { table: true }),
    };
  }
  if (group === "posts" && verb === "watch") {
    if (!arg || rest.length) throw new UsageError("Usage: indrava posts watch <id>");
    return { ...common, name: "posts watch", id: arg, wait: wait as Wait };
  }
  if (group === "posts" && verb && verb in ACTIONS) {
    extra(2);
    const action = ACTIONS[verb as keyof typeof ACTIONS];
    // with --data the body may hold the text, channels and time: the API checks them
    if (!data && !values.text.length) throw new UsageError("--text is required (or --data)");
    // a draft may wait for its channels; anything that publishes needs them now
    if (!data && action !== "draft" && !values.channel.length)
      throw new UsageError("--channel is required");
    if (action === "schedule") {
      if (!data && !values.at)
        throw new UsageError("--at is required, e.g. --at 2027-01-31T09:00:00Z");
    } else if (values.at) throw new UsageError(`--at only goes with "posts schedule"`);
    if ((values.date || values.timezone) && !values.at)
      throw new UsageError("--date and --timezone go with --at");
    const when = values.at
      ? atFlags({ at: values.at, date: values.date, zone: values.timezone })
      : undefined;
    if (values["text-only"] && verb !== "preview" && !values["dry-run"])
      throw new UsageError("--text-only goes with posts preview or --dry-run");
    return {
      ...common,
      name: "posts save",
      action,
      ...(verb === "preview" && { preview: true }),
      text: values.text,
      channels: values.channel,
      media: values.media,
      ...(when && (hasOffset(when.at) && !when.date ? { at: resolveAt(when, "UTC") } : { when })),
      ...(values["idempotency-key"] && { idempotencyKey: values["idempotency-key"] }),
      ...(data && { data }),
      ...(wait && { wait }),
      ...(values["print-body"] && { printBody: true }),
      ...(values["text-only"] && { textOnly: true }),
      ...(values["skip-blocked"] && { skipBlocked: true }),
    };
  }
  throw new UsageError(`Unknown command: ${positionals.join(" ")}`);
}

/** posts create|schedule|publish: the --data body, with the flags given over it. */
export function saveBody(
  cmd: Command & { name: "posts save" },
  read: (data: string) => Record<string, unknown>,
) {
  const base = cmd.data ? read(cmd.data) : {};
  // a dry run sends nothing, so the file's own action is previewed as written
  const preview = base.dryRun === true || !!cmd.preview;
  // never override an action the file asked for: a silent draft looked like a publish (R7-1)
  if (!preview && base.action !== undefined && base.action !== cmd.action) {
    const verb = { draft: "create", schedule: "schedule", now: "publish" }[cmd.action];
    const right =
      { now: "publish", schedule: "schedule", draft: "create" }[String(base.action)] ?? "save";
    throw new UsageError(
      `action "${base.action}" in --data conflicts with \`posts ${verb}\` (${cmd.action}); use \`posts ${right}\``,
    );
  }
  let parts: { text: string; mediaIds?: string[] }[] | undefined = cmd.text.length
    ? cmd.text.map((text) => ({ text }))
    : (base.parts as { text: string }[] | undefined);
  // --media attaches to the first part, also to one from --data
  if (cmd.media.length && parts?.[0])
    parts = [{ ...parts[0], mediaIds: cmd.media }, ...parts.slice(1)];
  return {
    ...base,
    ...(parts && { parts }),
    ...(cmd.channels.length && { targets: cmd.channels.map((channelId) => ({ channelId })) }),
    action: preview && base.action !== undefined ? base.action : cmd.action,
    ...(cmd.at && { scheduledAt: cmd.at }),
  };
}

/** connect <provider> [--client name] [--expires 7d]; channels connect also [--invite] [--field k=v] [--no-open] */
function connect(argv: string[], channels = false): Command {
  let parsed: ReturnType<typeof parseArgs<{ options: typeof CONNECT; allowPositionals: true }>>;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: channels ? { ...CONNECT, ...CHANNELS_CONNECT } : CONNECT,
    });
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  const { values, positionals } = parsed;
  if (positionals.length !== 1)
    throw new UsageError(
      channels
        ? "Usage: indrava channels connect <provider> [--field key=value ...] [--no-open] | --invite [--client name] [--expires 7d]"
        : "Usage: indrava connect <provider> [--client name] [--expires 7d]",
    );
  if (channels) {
    const v = values as typeof values & { invite?: boolean; field?: string[]; "no-open"?: boolean };
    if (!v.invite && (values.client || values.expires))
      throw new UsageError("--client and --expires go with --invite");
    const fields: Record<string, string> = {};
    for (const f of v.field ?? []) {
      const at = f.indexOf("=");
      if (at < 1) throw new UsageError(`--field is key=value: ${f}`);
      fields[f.slice(0, at)] = f.slice(at + 1);
    }
    return {
      name: "channels connect",
      provider: positionals[0] as string,
      invite: !!v.invite,
      open: !v["no-open"],
      fields,
      json: values.json,
      ...(values["dry-run"] && { dryRun: true }),
      ...(values["api-url"] && { apiUrl: values["api-url"] }),
      ...(values.client && { clientName: values.client }),
      ...(values.expires && { expiresIn: seconds(values.expires) }),
    };
  }
  return {
    name: "connect",
    provider: positionals[0] as string,
    json: values.json,
    ...(values["dry-run"] && { dryRun: true }),
    ...(values["api-url"] && { apiUrl: values["api-url"] }),
    ...(values.client && { clientName: values.client }),
    ...(values.expires && { expiresIn: seconds(values.expires) }),
  };
}
const CONNECT = {
  json: { type: "boolean", default: false },
  "dry-run": { type: "boolean", default: false },
  "api-url": { type: "string" },
  client: { type: "string" },
  expires: { type: "string" },
} as const;
const CHANNELS_CONNECT = {
  invite: { type: "boolean", default: false },
  field: { type: "string", multiple: true, default: [] },
  "no-open": { type: "boolean", default: false },
} as const;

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
      date: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      "batch-key": { type: "string" },
      every: { type: "string" },
      start: { type: "string" },
      data: { type: "string" },
      file: { type: "string", short: "f" },
      wait: { type: "boolean", default: false },
      // posts preview prints a table anyway; accepted so scripts can say so
      table: { type: "boolean", default: false },
      cache: { type: "boolean", default: false },
      "wait-inbox": { type: "boolean", default: false },
      timeout: { type: "string" },
      "print-body": { type: "boolean", default: false },
      "text-only": { type: "boolean", default: false },
      "skip-blocked": { type: "boolean" },
      "first-comment": { type: "boolean", default: false },
      delay: { type: "string" },
      shorten: { type: "boolean", default: false },
      "utm-source": { type: "string" },
      "utm-medium": { type: "string" },
      domain: { type: "string" },
    },
  });
/** Where an option a short command refuses is taken. */
const HINTS: Record<string, string> = {
  set: "--set goes with: indrava channels defaults <id> --set key=value",
  client:
    "--client goes with commands that take clientId, e.g. indrava posts save --client <name> --data @post.json",
  key: "--key goes with: indrava login --key",
};
