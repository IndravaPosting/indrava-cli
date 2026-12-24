// argv of `indrava campaign|servers|notify|calendar ...`: campaigns, their holds, notifications.
import { parseArgs } from "node:util";
import { type Client, parseWhen } from "@indrava/sdk";
import { UsageError } from "#/args-error.ts";

export type CampaignCmd = {
  name: "campaign";
  group: "campaign" | "servers" | "notify" | "calendar" | "completion" | "complete";
  verb: string;
  args: string[];
  o: Flags;
  json: boolean;
  dryRun: boolean;
  /** `--yes` (args.ts takes it off any command): go ahead without asking */
  yes?: boolean;
  apiUrl?: string;
};

// [min positionals, max positionals (Infinity: any), required flags]
const VERBS: Record<string, Record<string, [number, number, string[]?]>> = {
  campaign: {
    create: [0, 0],
    list: [0, 0],
    status: [1, 1],
    timeline: [1, 1],
    logs: [1, 1],
    diff: [1, 1, ["file"]],
    export: [1, 1],
    move: [1, 1, ["at"]],
    edit: [1, 1],
    versions: [1, 1],
    restore: [2, 2],
    unhold: [2, Number.POSITIVE_INFINITY],
    promote: [1, 1, ["at"]],
    pause: [1, 1],
    resume: [1, 1],
    cancel: [1, 1],
    update: [1, 1, ["file"]],
    hold: [2, Number.POSITIVE_INFINITY],
    // one positional with --again alone (campaign.ts checks)
    release: [1, Number.POSITIVE_INFINITY],
    add: [1, Number.POSITIVE_INFINITY],
    remove: [2, Number.POSITIVE_INFINITY],
    confirm: [1, 1],
    reject: [1, 1, ["reason"]],
    snooze: [1, 1],
    "undo-edit": [2, 2],
    clone: [1, 1],
    share: [1, 1],
    shares: [1, 1],
    unshare: [1, 2],
    simulate: [1, 1, ["from", "to"]],
    preset: [1, 2],
  },
  servers: {
    hold: [1, 1, ["until"]],
    release: [1, 1],
    holds: [0, 0],
    find: [1, Number.POSITIVE_INFINITY],
  },
  notify: { add: [0, 0, ["to"]], list: [0, 0], remove: [1, 1] },
  calendar: { "": [0, 0] },
  completion: { bash: [0, 0], zsh: [0, 0], fish: [0, 0] },
  complete: { campaigns: [0, 1], servers: [0, 1], roles: [0, 1] },
};

const USAGE: Record<string, string> = {
  campaign:
    "indrava campaign create -f <file> [--name n] [--at <date>] [--tz zone] [--ends <date>|none] [--test] [--dry-run] [--exclude a,b | --only a,b] [--hold a,b --until <date> [--on-release send|skip|ask] [--reason t]] [--confirm start,late-waves --lead 1h --timeout 30m --on-timeout hold|send|cancel] [--notify discord:x|email:x|webhook:x] [--spread 10m] [-i]\n" +
    "       indrava campaign list | status|timeline|logs|diff <c> [--at <date>] | export <c> [-o file] | move <c> --at <date> [--only-start] | promote <c> --at d [--name n] [--tz z] | pause|resume <c> | cancel <c> [--delete-messages]\n" +
    "       indrava campaign edit <c> [--at d] [--only-start] [--tz z] [--ends d|none] [--name n] [--theme t] [--spread 10m] [--confirm start,late-waves|none --lead --timeout --on-timeout --by] [--hold a,b --until d --on-release r --reason t] [--unhold a,b] [--exclude a,b] [--include a,b] [--only a,b|none] [--notify x] [-f file] [--version n] [--force] [--dry-run] | unhold <c> <server...>\n" +
    "       indrava campaign diff <c> -f campaign.json | versions <c> | restore <c> <version> [--dry-run]\n" +
    "       indrava campaign update <c> -f <file> [--force] | hold <c> <server...> [--until d] [--reason t] [--on-release r] | release <c> <server...> [--now] [--again key,key] [--yes] | add <c> <server...> [--now] [--again key,key] [--yes] | remove <c> <server...>\n" +
    "       after the first send, release|unhold|add show who gets the message and ask (--yes: no question; --dry-run: show and stop); a server that has it is never sent it again unless --again names its key\n" +
    "       indrava campaign clone <c> [--name n] [--at d] | simulate <c> --from d --to d | share <c> | shares <c> | unshare <c> [share-id|all] | preset save <name> [flags] | preset list | preset rm <name>  (create takes --preset <name>; servers are names, @tag or @alias)\n" +
    "       indrava campaign confirm <c> [--action start] [--without a,b] | reject <c> --reason t | snooze <c> [--for 30m] | undo-edit <c> <edit>",
  servers:
    "indrava servers hold <server> --until <date> [--reason t] [--on-release send|skip|ask] | release <server> | holds | find <text>",
  completion: "indrava completion bash|zsh|fish",
  complete: "indrava __complete campaigns|servers|roles [prefix]",
  notify:
    "indrava notify add (--campaign <c> | --all) --to discord:<x>|email:<x>|webhook:<x>|push [--events a,b] [--digest hourly] | list | remove <id>",
  calendar: "indrava calendar [--days 14] [--from d] [--ics] [--tz zone]",
};

export const isCampaign = (argv: string[]) =>
  ["campaign", "notify", "calendar", "completion", "__complete"].includes(argv[0] ?? "") ||
  (argv[0] === "servers" && ["hold", "holds", "find"].includes(argv[1] ?? ""));

const read = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      file: { type: "string", short: "f" },
      name: { type: "string" },
      at: { type: "string" },
      tz: { type: "string" },
      ends: { type: "string" },
      hold: { type: "string" },
      exclude: { type: "string" },
      only: { type: "string" },
      include: { type: "string" },
      until: { type: "string" },
      "on-release": { type: "string" },
      reason: { type: "string" },
      confirm: { type: "string" },
      lead: { type: "string" },
      timeout: { type: "string" },
      "on-timeout": { type: "string" },
      notify: { type: "string", multiple: true },
      spread: { type: "string" },
      "spread-order": { type: "string" },
      by: { type: "string" },
      theme: { type: "string" },
      "only-start": { type: "boolean", default: false },
      unhold: { type: "string" },
      version: { type: "string" },
      output: { type: "string", short: "o" },
      preset: { type: "string" },
      from: { type: "string" },
      ics: { type: "boolean", default: false },
      interactive: { type: "boolean", short: "i", default: false },
      "delete-messages": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      now: { type: "boolean", default: false },
      again: { type: "string" },
      action: { type: "string" },
      without: { type: "string" },
      for: { type: "string" },
      campaign: { type: "string" },
      all: { type: "boolean", default: false },
      to: { type: "string", multiple: true },
      events: { type: "string" },
      digest: { type: "string" },
      days: { type: "string" },
      json: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      test: { type: "boolean", default: false },
      "api-url": { type: "string" },
    },
  });

export type Flags = ReturnType<typeof read>["values"];

export const list = (s?: string) =>
  s
    ?.split(",")
    .map((x) => x.trim())
    .filter(Boolean);

export function campaignArgs(argv: string[]): CampaignCmd {
  const group = (argv[0] === "__complete" ? "complete" : argv[0]) as CampaignCmd["group"];
  const verb = group === "calendar" ? "" : (argv[1] ?? "");
  const table = VERBS[group] ?? {};
  const spec = table[verb];
  if (!spec) throw new UsageError(`Usage: ${USAGE[group]}`);
  let v: ReturnType<typeof read>;
  try {
    v = read(argv.slice(group === "calendar" ? 1 : 2));
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  const o = v.values;
  const [min, max, need = []] = spec;
  const n = v.positionals.length;
  const sub = group === "campaign" && verb === "preset" ? (v.positionals[0] ?? "") : "";
  const badSub = verb === "preset" && !["save", "list", "rm"].includes(sub);
  const missing = need.filter((k) => !(o as Record<string, unknown>)[k]);
  const needsFile = group === "campaign" && verb === "create" && !o.file && !o.interactive;
  // a hold at creation needs its end; a preset may carry it
  const needsUntil = group === "campaign" && verb === "create" && o.hold && !o.until && !o.preset;
  const needsScope = group === "notify" && verb === "add" && !o.campaign && !o.all;
  if (n < min || n > max || badSub || missing.length || needsFile || needsUntil || needsScope)
    throw new UsageError(`Usage: ${USAGE[group]}`);
  const days = o.days === undefined ? undefined : Number(o.days);
  if (days !== undefined && !(days > 0)) throw new UsageError("--days takes a number of days");
  return {
    name: "campaign",
    group,
    verb,
    args: v.positionals,
    o,
    json: o.json,
    dryRun: o["dry-run"],
    ...(o["api-url"] && { apiUrl: o["api-url"] }),
  };
}

export type Api = Client;
export type Result = { data: unknown; lines: string[]; code?: number };

export const zoneOf = (tz?: string) => tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

/** "tomorrow 6pm" in `tz` as an instant (ISO). */
export function when(text: string | undefined, tz?: string): string | undefined {
  if (!text) return undefined;
  try {
    return parseWhen(text, { tz: zoneOf(tz), now: new Date() }).toISOString();
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
}

/** An instant as the workspace's wall clock, with the zone named. */
export const show = (iso: string | undefined, tz: string) =>
  iso ? `${new Date(iso).toLocaleString("sv-SE", { timeZone: tz }).slice(0, 16)} ${tz}` : "-";

/** A `--notify`/`--to` word as the API reads it (discord:x, slack:x, teams:x, webhook:x, email:x or push), checked. */
export const destination = (s: string) => {
  const type = s.split(":")[0] ?? "";
  if (
    !["discord", "slack", "teams", "email", "webhook", "push"].includes(type) ||
    (type !== "push" && !s.includes(":"))
  )
    throw new UsageError(
      `--notify takes discord:<x>, email:<x> or webhook:<x> or push, not "${s}"`,
    );
  return s;
};
