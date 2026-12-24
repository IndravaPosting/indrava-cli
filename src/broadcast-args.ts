// The options of `indrava broadcast ...`, `indrava posts unsend` and `indrava posts resend`.
import { parseArgs } from "node:util";
import { seconds, UsageError } from "#/args-error.ts";
import type { Wait } from "#/args-types.ts";

export const VERBS = [
  "plan",
  "preview",
  "send",
  "diff",
  "apply",
  "edit",
  "reply",
  "export",
  "schema",
  "themes",
  "sends",
];
export type Broadcast = {
  verb: string;
  file?: string;
  /** the post (diff, apply, edit, reply, export) */
  post?: string;
  test: boolean;
  again: boolean;
  /** plan: a role that cannot ping is an error (exit 2) */
  strict: boolean;
  /** send: print each message's jump link and open the first */
  open: boolean;
  /** preview --test: make the file's codes as test codes and show them */
  mint: boolean;
  partner?: string;
  /** plan, send: only these partners or servers of the group (id, key or name) */
  only: string[];
  /** plan, preview, send: the day to show or send as (a theme is picked by it) */
  at?: Date;
  /** plan, preview, send: a theme's name, "auto" or "none" */
  theme?: string;
  out?: string;
  mobile: boolean;
  /** schema: the `codes` object instead of the card block */
  codes: boolean;
  /** which edit or reply of the file */
  pick?: string;
  /** apply: print the plan, change nothing */
  dryRun?: boolean;
  /** apply: let a change go through that deletes a message and sends it again */
  allowReplace?: boolean;
  vars: Record<string, string>;
  json: boolean;
  yes: boolean;
  apiUrl?: string;
};

export function broadcastArgs(argv: string[]): Broadcast & { name: "broadcast"; wait: Wait } {
  const { values: v, positionals } = strict(() => read(spread(argv, "--only")));
  const [verb = "", post, ...rest] = positionals;
  if (v.only.length && !["plan", "send"].includes(verb))
    throw new UsageError("--only goes with broadcast plan or broadcast send");
  // a flag that is ignored would read as "nothing is sent" on a verb that sends
  if ((v["dry-run"] || v["allow-replace"]) && verb !== "apply")
    throw new UsageError(
      "--dry-run and --allow-replace go with broadcast apply (plan is a send's dry run)",
    );
  if (!VERBS.includes(verb)) throw new UsageError(`Usage: indrava broadcast ${VERBS.join("|")}`);
  const wantsPost = ["diff", "apply", "edit", "reply", "export", "sends"].includes(verb);
  if (
    rest.length ||
    (post !== undefined) !== wantsPost ||
    (!["export", "schema", "sends"].includes(verb) && !v.file)
  )
    throw new UsageError(
      `Usage: indrava broadcast ${verb}${["export", "schema", "sends"].includes(verb) ? "" : " -f <file.yaml>"}${wantsPost ? " <post-id>" : ""}`,
    );
  const vars = Object.fromEntries(
    v.var.map((x) => {
      const [k, value] = x.split(/=(.*)/s, 2);
      if (!k || value === undefined) throw new UsageError("--var takes name=value");
      return [k, value];
    }),
  );
  return {
    name: "broadcast",
    verb,
    ...(v.at && { at: day(v.at) }),
    ...(v.theme && { theme: v.theme }),
    vars,
    only: v.only,
    test: v.test,
    again: v.again,
    strict: v.strict,
    open: v.open,
    mint: v.mint,
    mobile: v.mobile,
    codes: v.codes,
    json: v.json,
    yes: v.yes,
    ...(v.file && { file: v.file }),
    ...(post && { post }),
    ...(v.partner && { partner: v.partner }),
    ...(v.out && { out: v.out }),
    ...(v.id && { pick: v.id }),
    ...(v["dry-run"] && { dryRun: true }),
    ...(v["allow-replace"] && { allowReplace: true }),
    wait: { inbox: false, timeout: v.timeout ? seconds(v.timeout) : 900 },
    ...(v["api-url"] && { apiUrl: v["api-url"] }),
  };
}
/** `2026-12-20` is that day (noon UTC, the same local day nearly everywhere); a full time is itself. */
const day = (v: string): Date => {
  const at = new Date(/^\d{4}-\d\d-\d\d$/.test(v) ? `${v}T12:00:00Z` : v);
  if (Number.isNaN(+at))
    throw new UsageError(`--at ${v} is no date: use 2026-12-20 or a time with its offset`);
  return at;
};
const read = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      file: { type: "string", short: "f" },
      var: { type: "string", multiple: true, default: [] },
      test: { type: "boolean", default: false },
      again: { type: "boolean", default: false },
      strict: { type: "boolean", default: false },
      open: { type: "boolean", default: false },
      mint: { type: "boolean", default: false },
      mobile: { type: "boolean", default: false },
      codes: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
      partner: { type: "string" },
      only: { type: "string", multiple: true, default: [] },
      at: { type: "string" },
      theme: { type: "string" },
      out: { type: "string" },
      id: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      "allow-replace": { type: "boolean", default: false },
      timeout: { type: "string" },
      "api-url": { type: "string" },
    },
  });

export type Unsend = {
  id: string;
  partners: string[];
  /** counted from 1 */
  part?: number;
  /** only the older copies a resend or a late send left behind; the current message stays */
  superseded: boolean;
  /** with --superseded: list them, delete nothing */
  dryRun: boolean;
  json: boolean;
  yes: boolean;
  apiUrl?: string;
};
export function unsendArgs(argv: string[]): Unsend & { name: "posts unsend" } {
  const { values: v, positionals } = strict(() =>
    parseArgs({
      args: spread(argv, "--partner"),
      allowPositionals: true,
      options: {
        partner: { type: "string", multiple: true, default: [] },
        part: { type: "string" },
        superseded: { type: "boolean", default: false },
        "dry-run": { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        yes: { type: "boolean", default: false },
        "api-url": { type: "string" },
      },
    }),
  );
  const part = v.part === undefined ? undefined : Number(v.part);
  if (positionals.length !== 1 || (part !== undefined && !(Number.isInteger(part) && part > 0)))
    throw new UsageError(
      "Usage: indrava posts unsend <post-id> [--partner key ...] [--part 1] [--superseded [--dry-run]] (parts count from 1)",
    );
  // a plain unsend has no dry run: an ignored flag would delete
  if (v["dry-run"] && !v.superseded)
    throw new UsageError("--dry-run goes with --superseded: a plain unsend has no dry run");
  return {
    name: "posts unsend",
    id: positionals[0] as string,
    partners: v.partner.flatMap((p) => p.split(",")).filter(Boolean),
    superseded: v.superseded,
    dryRun: v["dry-run"],
    json: v.json,
    yes: v.yes,
    ...(part && { part }),
    ...(v["api-url"] && { apiUrl: v["api-url"] }),
  };
}

export type Resend = {
  id: string;
  partners: string[];
  /** counted from 1; none: every part */
  parts: number[];
  dryRun: boolean;
  force: boolean;
  json: boolean;
  apiUrl?: string;
};
export function resendArgs(argv: string[]): Resend & { name: "posts resend" } {
  const { values: v, positionals } = strict(() =>
    parseArgs({
      args: spread(argv, "--partner"),
      allowPositionals: true,
      options: {
        partner: { type: "string", multiple: true, default: [] },
        parts: { type: "string" },
        "dry-run": { type: "boolean", default: false },
        force: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        "api-url": { type: "string" },
      },
    }),
  );
  const partners = v.partner.flatMap((p) => p.split(",")).filter(Boolean);
  const parts = (v.parts ?? "").split(",").filter(Boolean).map(Number);
  if (
    positionals.length !== 1 ||
    !partners.length ||
    parts.some((n) => !(Number.isInteger(n) && n > 0))
  )
    throw new UsageError(
      "Usage: indrava posts resend <post-id> --partner key ... [--parts 1,2] [--dry-run] [--force] (parts count from 1)",
    );
  return {
    name: "posts resend",
    id: positionals[0] as string,
    partners,
    parts,
    dryRun: v["dry-run"],
    force: v.force,
    json: v.json,
    ...(v["api-url"] && { apiUrl: v["api-url"] }),
  };
}

/** `--partner a b c` as `--partner a --partner b --partner c`: a flag's values run to the next flag. */
export function spread(argv: string[], flag: string): string[] {
  const out: string[] = [];
  let open = false;
  for (const a of argv) {
    if (a.startsWith("-")) open = a === flag;
    else if (open && out.at(-1) !== flag) out.push(flag);
    out.push(a);
  }
  return out;
}

/** parseArgs' own complaints (an unknown flag, a missing value) as usage errors. */
function strict<T>(parse: () => T): T {
  try {
    return parse();
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
}
