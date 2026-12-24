// `indrava posts add-channel|remove-channel|backfill|retry-left-out`: a stored post's channels.
import { parseArgs } from "node:util";
import { resolveAt } from "@indrava/sdk";
import { UsageError } from "#/args-error.ts";
import { spread } from "#/broadcast-args.ts";

const VERBS = ["add-channel", "remove-channel", "backfill", "retry-left-out"] as const;
export type PostsChannels = {
  name: "posts channels";
  verb: (typeof VERBS)[number];
  id: string;
  /** ids, or the words `--channel` takes elsewhere (a platform, a name, a set) */
  channels: string[];
  dryRun: boolean;
  allowDuplicate: boolean;
  /** backfill at a later time, as typed (`now` is no time): the workspace's zone unless it has an offset */
  at?: string;
  json: boolean;
  apiUrl?: string;
};

export const isPostsChannels = (argv: string[]) =>
  argv[0] === "posts" && (VERBS as readonly string[]).includes(argv[1] ?? "");

const USAGE: Record<PostsChannels["verb"], string> = {
  "add-channel":
    "Usage: indrava posts add-channel <post> <channel ...> [--dry-run] [--allow-duplicate]",
  "remove-channel": "Usage: indrava posts remove-channel <post> <channel ...> [--dry-run]",
  backfill:
    "Usage: indrava posts backfill <post> --channel <channel ...> [--at now|<time>] [--dry-run] [--allow-duplicate]",
  "retry-left-out": "Usage: indrava posts retry-left-out <post> [--dry-run]",
};

/** `argv` from the verb on. */
export function postsChannelsArgs(argv: string[]): PostsChannels {
  const verb = argv[0] as PostsChannels["verb"];
  let parsed: ReturnType<typeof read>;
  try {
    parsed = read(spread(argv.slice(1), "--channel"));
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  const { values: v, positionals } = parsed;
  const [id, ...rest] = positionals;
  const channels = [...rest, ...v.channel].flatMap((c) => c.split(",")).filter(Boolean);
  const needsChannels = verb !== "retry-left-out";
  if (!id || needsChannels !== channels.length > 0) throw new UsageError(USAGE[verb]);
  if (v.at !== undefined && verb !== "backfill")
    throw new UsageError("--at goes with posts backfill");
  const at = v.at && v.at !== "now" ? v.at : undefined;
  try {
    // checked as far as it can be without the workspace's zone
    if (at) resolveAt({ at }, "UTC");
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  // a flag the verb would ignore is refused, never dropped
  if (
    (verb === "remove-channel" && v["allow-duplicate"]) ||
    (verb === "retry-left-out" && v["allow-duplicate"])
  )
    throw new UsageError(USAGE[verb]);
  return {
    name: "posts channels",
    verb,
    id,
    channels,
    dryRun: v["dry-run"],
    allowDuplicate: v["allow-duplicate"],
    ...(at && { at }),
    json: v.json,
    ...(v["api-url"] && { apiUrl: v["api-url"] }),
  };
}

const read = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      channel: { type: "string", multiple: true, default: [] },
      at: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      "allow-duplicate": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      "api-url": { type: "string" },
    },
  });
