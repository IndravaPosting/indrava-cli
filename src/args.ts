import { parseArgs } from "node:util";
import { OPERATIONS, type OperationId } from "#/operations.ts";
import { hasOffset, resolveAt, type When } from "#/when.ts";

export class UsageError extends Error {}

export const USAGE = `indrava <command> [options]

  login                      sign in in the browser (device code)
  login --key                paste an API key instead (or pipe it on stdin)
  logout                     forget the stored credential
  whoami                     the workspace, scopes, plan and timezone of the credential
  doctor                     the API in use and where it came from, the key, the workspace,
                             CLI and API versions, and what looks wrong
  --version, -v              the CLI's version
  connect <provider>         make a connect link, print it, wait until it is used
                             [--client name] [--expires 7d]
  channels connect <provider> connect an account: OAuth platforms print the sign-in URL (and
                             open it, unless --no-open); typed-field platforms list their
                             fields, then take --field key=value ...; --invite makes a link
                             for someone else instead [--client name] [--expires 7d]
  channels list|show <id>|rename <id> --name x
                             list: a header row, then id provider handle name status clientId
                             [--fields a,b,c] any of the channel's fields (also with --json)
  channels defaults <id> --set key=value ...   post settings new posts start with
  channels options <id> <field> [--<other-field> value]   choices of a live field
  clients list|create --name x|assign --client <name> --channels a,b [--dry-run]
  posts status <id>|approve <id>
  broadcasts groups|partners list    broadcasts check --group <id>
  broadcasts send-test --group <id> -f message.json
  campaigns list|create -f campaign.json|results <id>
  announcements list|add|update <id>|remove <id>   Slack/Discord channels that get a card
                             when a post is out (needs a key with settings:write)
                             add --type discord --url <webhook> --name x [-f style.json]
  announcements test [--id <id>|--type t --url u] [--post-id p] [--dry-run]   send a sample
                             (--dry-run: the payload and files, nothing sent)
  announcements render [--id <id>] [--style '{...}'] [--post-id p]   the exact message JSON
  announcements emoji-pack --id <id>   platform logo emoji into the destination's style
  commands                   every command, one per API operation
  posts list                 [--status draft|scheduled|published|failed ...] [--limit n] [--table]
  posts create               save a draft          --text "..." --channel <id>
  posts schedule             publish at a time     --text "..." --channel <id> --at <time>
                             --at takes ISO with Z/offset, or local "2026-12-12 20:00", or 20:00
                             with --date 2026-12-12; local times are read in --timezone <IANA>,
                             else the workspace's zone (whoami). Also posts reschedule|patch.
  posts publish              publish now           --text "..." --channel <id>
  posts preview <id>         how each channel will show a saved post
  posts preview              what publishing would send, a row per channel: text, link,
                             first comment, cover, problems (a server dry run) [--table]
                             [--text-only] leave the media out of the checks
                             all four also take --data <json|@file|-> (or -f file): the
                             whole body, with --text, --channel, --media and --at over it
                             [--print-body] the exact JSON sent to POST /posts, on stderr
                             (with --dry-run: printed, nothing sent)
  posts watch <id>           follow a post until every channel is done (see --wait)
  posts submit <id>          send a draft on its way: for approval where the workspace asks
  posts enqueue <id>         schedule a draft at the next free slot of each channel
                             [--skip-blocked] take channels that cannot publish off the post
  slots set --channel <set|ids,...> --at 20:00 [--at 09:00] [--days daily|weekdays|weekends|mon,wed]
                             [--timezone Zone]   the same posting times on every channel of a
                             set (name or id) or list; queue set-zone --channel ... sets the zone
  posts delete <id>          delete a post
  media upload <file>        add an image or video; prints the id for --media
                             [--cache] a file sent before (same content) is not sent again
  posts import <file>        create many posts from a .csv, a JSON array or NDJSON of posts
                             schedule -f bodies (local media paths uploaded)
                             [--mode draft|schedule|queue] [--format ISO|...] (CSV dates)
                             [--timezone Zone] [--dry-run] a row per post: local time, UTC,
                             channels, problems [--batch-key k] a retry is safe
                             [--every 1d|12h|30m --at 20:00 --start 2026-12-12 --timezone Zone]
                             posts without a time get one each, in file order, in --timezone
                             or the workspace's zone (days keep the
                             wall clock across DST; without --start: the next --at from now)
                             CSV columns (any order, one row per post): text (thread parts
                             split by a "---" line), date, time (or datetime), timezone,
                             draft, client, tags (a|b), channels (names or ids, a|b) or one
                             TRUE/FALSE column per channel name, link, first_comment
                             (firstComment), headline body short title hashtags (also
                             copy.headline copy.body copy.short copy.title copy.tags
                             copy.link copy.firstComment), video cover captions (local paths
                             or media ids), media_ids (a|b), media_url_1..10, alt_1..10,
                             thumbnail_url, campaign (utm_campaign), standard (JSON, e.g.
                             {"firstCommentDelayMinutes":3,"links":{"shorten":true}}), id
                             (updates that post), <platform>.<setting> (e.g. youtube.title)
  analytics overview         totals for a period   --from <ISO time> --to <ISO time>
  usage                      the plan, what is used of each limit, API requests per day
  webhooks list|get|create|update|delete|test|deliveries   manage webhook endpoints
  webhooks rotate-secret <id>                 a new signing secret (the old one works 24 h)
  webhooks redeliver <id> <delivery-id>       send a delivery again
  links domain setup <host> [--platform x] [--write file]   a short-link domain's DNS records or
                             forwarding rules (also "links domains setup"; --platform
                             cloudflare-worker, next, nginx, ...; --write saves the snippets)
  setup links                link defaults for every channel (or --channel words), then a
                             preview of a sample post: [--first-comment] the link goes in
                             the first comment [--delay 3] minutes after the post;
                             [--shorten] short links; [--utm-source x] [--utm-medium y]
                             (platform: each channel's own); [--domain host] a verified domain
  links domain dns <host> [--cloudflare-token t]   add the domain's DNS records: through a
                             Cloudflare API token (then verify), else a Domain Connect link

  Every API operation is also a command, named after it: "indrava commands" lists them.
    indrava channels list
    indrava media import-url --url https://example.com/a.png
    indrava feeds save --data @feed.json
  Values in the address come first (<id>), every other input is --name value; repeat a
  flag for a list. --data takes the whole input as JSON: text, @file, or - for stdin.

  --text, --channel and --media repeat: several --text make a thread, several --channel
  cross-post, --media attaches files to the first part.
  --channel     an id, a channel set's name, @handle, a channel name, a platform (instagram),
                or all; the first that matches wins, in that order. "all" is every publishing
                channel (partner broadcast channels left out); "all+broadcast" adds them. A word that matches several
                channels exits 2 listing them. Preview and --wait print what each word became.
                In --data: "channels": "all" | ["name", ...]; targets[].channelId takes the same.
  --media       a media id or a local file (uploaded once, cached by content). In --data:
                "media": ["a.jpg", ...] or { "video", "cover", "captions" } (local paths or ids).
                "campaign": "spring" in --data sets utm_campaign on every channel's links.
  --skip-blocked with posts create/schedule/publish/preview: a channel that cannot take the
                post (paused, disconnected, platform refusal such as Pinterest trial access)
                is left out and printed as "Left out ..." instead of failing the post. On by
                default when a --channel word is a channel set (--data skipBlocked:false: off).
  --idempotency-key <key>  with posts create/schedule/publish: a retry returns the same post
  429 (rate limited): every command waits for Retry-After and retries, up to 5 times, with
                the same Idempotency-Key, so a retried send never makes a second post.
  --wait        with posts create|save|schedule|publish|retry: follow the post, a line per
                channel status. publish/retry/save with action "now": until every channel is
                published or failed. schedule/create: only until the post is accepted
                (scheduled, a draft, awaiting approval), not until its time comes.
                "Waiting in the inbox" counts as done with a note; --wait-inbox keeps waiting.
                --timeout <seconds|10m> (default 600). Exit 0 published, 1 failed, 2 timed out.
  --json        machine-readable output on stdout (errors as JSON on stderr)
  --yes         publish or schedule to more than 5 channels, or to "all", without asking
                (it lists them and asks on a terminal; without one, it exits 2 with the list)
  --dry-run     print the request a write would send, send nothing
  --client      a client by name, for any command that takes clientId
  -f <file>     the whole input as JSON from a file (same as --data @file)
  --api-url     API to talk to (default: $INDRAVA_API_URL, else the one you logged in to, else https://api.indrava.net)
  $INDRAVA_API_KEY overrides the stored credential (for CI and agents).

Exit codes: 0 ok, 1 the API refused or failed, 2 bad usage, 3 not signed in.`;

// dryRun: print the request a write would send instead of sending it
// yes: --yes, skips the confirmation of a publish to many (or "all") channels
type Common = { json: boolean; apiUrl?: string; dryRun?: boolean; yes?: boolean };
export type SetupLinks = {
  name: "setup links";
  firstComment: boolean;
  delay?: number;
  shorten: boolean;
  utmSource?: string;
  utmMedium?: string;
  channels: string[];
  domain?: string;
};
export type Command = Common &
  (
    | { name: "logout" | "commands" | "version" | "doctor" }
    | SetupLinks
    // topic: the words before --help (`media upload`), empty for the whole usage
    | { name: "help"; topic?: string }
    // one API operation; `data` is the --data value, still to be read (text, @file or -)
    | {
        name: "call";
        id: OperationId;
        input: Record<string, unknown>;
        data?: string;
        // --client: a client's name, turned into `clientId` before the call
        clientName?: string;
        // "channels defaults": the --set values join the channel's current defaults
        mergeDefaults?: boolean;
        // posts save / posts retry --wait
        wait?: Wait;
        // posts reschedule|patch --at in local time: becomes scheduledAt once the zone is known
        when?: When;
        // links domain setup --write: the snippets go to this file
        write?: string;
        // channels list --fields: the columns (and the keys kept with --json)
        fields?: string[];
      }
    | { name: "connect"; provider: string; clientName?: string; expiresIn?: number }
    // channels connect: sign-in URL, typed fields (--field key=value) or, with invite, a link
    | {
        name: "channels connect";
        provider: string;
        invite: boolean;
        open: boolean;
        fields: Record<string, string>;
        clientName?: string;
        expiresIn?: number;
      }
    // cache: a file sent before (same sha256) is not sent again
    | { name: "media upload"; file: string; cache: boolean }
    | { name: "analytics overview"; from: string; to: string }
    | {
        name: "posts import";
        file: string;
        every?: string;
        at?: string;
        start?: string;
        mode?: string;
        format?: string;
        timezone?: string;
        dryRun: boolean;
        batchKey?: string;
      }
    | { name: "login"; key: boolean }
    | { name: "posts watch"; id: string; wait: Wait }
    | { name: "posts list"; status: string[]; limit?: number; table?: boolean }
    | {
        name: "posts save";
        action: "draft" | "schedule" | "now";
        // posts preview: a dry run on the server, a row per channel
        preview?: boolean;
        text: string[];
        channels: string[];
        media: string[];
        at?: string;
        // --at without an offset: resolved in --timezone or the workspace's zone
        when?: When;
        idempotencyKey?: string;
        // --data: the body the flags go over
        data?: string;
        wait?: Wait;
        // --print-body: the body as sent, on stderr
        printBody?: boolean;
        // --text-only: validation leaves the media out
        textOnly?: boolean;
        // --skip-blocked: channels that cannot take the post are left out (POST /posts skipBlocked)
        skipBlocked?: boolean;
      }
  );
/** --wait: how long, and whether a channel waiting in the platform's inbox counts as done. */
export type Wait = { inbox: boolean; timeout: number };
/** Operations --wait goes with (besides posts create|schedule|publish). */
const WAITS = new Set<OperationId>(["posts.save", "posts.retry"]);
const WAIT_HINT =
  "--wait, --wait-inbox and --timeout go with posts create|save|schedule|publish|retry; for a post that exists: indrava posts watch <id>";

const ACTIONS = {
  create: "draft",
  schedule: "schedule",
  publish: "now",
  preview: "now",
} as const;
/** Friendlier names for operations whose own name says less. */
const ALIASES: Record<string, OperationId> = {
  whoami: "info.me",
  usage: "usage.get",
  "posts delete": "posts.remove",
  "posts enqueue": "slots.enqueue",
  "posts submit": "approvals.submit",
  "links domain setup": "links.domainSetup",
  "links domains setup": "links.domainSetup",
  // without --cloudflare-token it becomes linkDns.domainConnect
  "links domain dns": "linkDns.cloudflare",
  "links domains dns": "linkDns.cloudflare",
  "analytics post": "info.postAnalytics",
  "channels show": "channels.get",
  "channels defaults": "channels.rename",
  "channels options": "channels.fieldOptionsQuery",
  "clients create": "clients.save",
  // reached with -f/--data only: with --text it is the command of its own below
  "posts create": "posts.save",
  "posts status": "posts.get",
  "posts approve": "approvals.decide",
  "broadcasts groups": "broadcasts.groups.list",
  "broadcasts partners": "broadcasts.partners.list",
  "broadcasts check": "broadcasts.partners.check",
  "campaigns list": "broadcasts.campaigns.list",
  "campaigns create": "broadcasts.campaigns.save",
  "campaigns results": "broadcasts.campaigns.history",
  "announcements list": "postAnnouncements.list",
  "announcements add": "postAnnouncements.create",
  "announcements update": "postAnnouncements.update",
  "announcements remove": "postAnnouncements.remove",
  "announcements test": "postAnnouncements.test",
  "announcements render": "postAnnouncements.render",
  "announcements emoji-pack": "postAnnouncements.emojiPack",
};
/** Input a short name implies. */
const PRESETS: Record<string, Record<string, unknown>> = {
  "posts approve": { decision: "approved" },
};
/** Operations whose own `dryRun` previews on the server: --dry-run asks them instead. */
const SERVER_DRY_RUN = new Set<OperationId>([
  "clients.assign",
  "bulk.import",
  "postAnnouncements.test",
]);
/** Short flag names for input fields. */
const RENAMED: Record<string, string> = {
  group: "groupId",
  channels: "channelIds",
  "cloudflare-token": "apiToken",
};
/** --platform names people type for links domain setup. */
const PLATFORMS: Record<string, string> = { "cloudflare-worker": "cloudflare", next: "nextjs" };

/** "7d", "12h", "30m", "90s" or plain seconds. */
export function seconds(text: string): number {
  const m = /^(\d+)([smhd]?)$/.exec(text.trim());
  if (!m) throw new UsageError(`Not a duration: ${text} (e.g. 7d, 12h, 30m)`);
  return (
    Number(m[1]) * { "": 1, s: 1, m: 60, h: 3600, d: 86_400 }[m[2] as "" | "s" | "m" | "h" | "d"]
  );
}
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
  const op = OPERATIONS[id];
  const params = pathParams(id);
  const given = words.slice(used);
  // "channels options <channel-id> <field>": the field is a word too
  const words2 = id === "channels.fieldOptionsQuery" ? [...params, "field"] : params;
  const usage = `Usage: indrava ${[...words.slice(0, used), ...words2.map((p) => `<${kebab(p)}>`)].join(" ")}`;
  if (given.length !== words2.length) throw new UsageError(usage);
  const input: Record<string, unknown> = {
    ...PRESETS[name],
    ...Object.fromEntries(words2.map((p, i) => [p, given[i]])),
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
    if (name === "skip-blocked") {
      input.skipBlocked = inline === undefined ? true : value(inline);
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
      const field = RENAMED[name] ?? camel(name);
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
