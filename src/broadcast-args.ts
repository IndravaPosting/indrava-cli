// The options of `indrava broadcast ...` and `indrava posts unsend`.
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
  vars: Record<string, string>;
  json: boolean;
  yes: boolean;
  apiUrl?: string;
};

export function broadcastArgs(argv: string[]): Broadcast & { name: "broadcast"; wait: Wait } {
  const { values: v, positionals } = strict(() => read(argv));
  const [verb = "", post, ...rest] = positionals;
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
      at: { type: "string" },
      theme: { type: "string" },
      out: { type: "string" },
      id: { type: "string" },
      timeout: { type: "string" },
      "api-url": { type: "string" },
    },
  });

export type Unsend = {
  id: string;
  partners: string[];
  /** counted from 1 */
  part?: number;
  json: boolean;
  yes: boolean;
  apiUrl?: string;
};
export function unsendArgs(argv: string[]): Unsend & { name: "posts unsend" } {
  const { values: v, positionals } = strict(() =>
    parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        partner: { type: "string", multiple: true, default: [] },
        part: { type: "string" },
        json: { type: "boolean", default: false },
        yes: { type: "boolean", default: false },
        "api-url": { type: "string" },
      },
    }),
  );
  const part = v.part === undefined ? undefined : Number(v.part);
  if (positionals.length !== 1 || (part !== undefined && !(Number.isInteger(part) && part > 0)))
    throw new UsageError(
      "Usage: indrava posts unsend <post-id> [--partner key ...] [--part 1] (parts count from 1)",
    );
  return {
    name: "posts unsend",
    id: positionals[0] as string,
    partners: v.partner.flatMap((p) => p.split(",")).filter(Boolean),
    json: v.json,
    yes: v.yes,
    ...(part && { part }),
    ...(v["api-url"] && { apiUrl: v["api-url"] }),
  };
}

/** parseArgs' own complaints (an unknown flag, a missing value) as usage errors. */
function strict<T>(parse: () => T): T {
  try {
    return parse();
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
}
