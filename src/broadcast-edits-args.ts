// The options of `indrava broadcast edits list|get|update` (the command is broadcast-edits.ts).
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { UsageError } from "#/args-error.ts";

export type Edits = {
  verb: "list" | "get" | "update";
  /** list: the post; get, update: the edit */
  id: string;
  all: boolean;
  at?: string;
  change?: Record<string, unknown>;
  dryRun: boolean;
  json: boolean;
  apiUrl?: string;
};

const USAGE = `Usage: indrava broadcast edits list <post-id> [--all]
       indrava broadcast edits get <edit-id>
       indrava broadcast edits update <edit-id> [--at <time>] [-f change.json | --patch '<json>'] [--dry-run]`;

export function editsArgs(argv: string[]): Edits & { name: "broadcast edits" } {
  let parsed: ReturnType<typeof read>;
  try {
    parsed = read(argv);
  } catch (e) {
    throw new UsageError(`${(e as Error).message}\n${USAGE}`);
  }
  const { values: v, positionals } = parsed;
  const [verb, id, ...rest] = positionals;
  if (!(verb === "list" || verb === "get" || verb === "update") || !id || rest.length)
    throw new UsageError(USAGE);
  const changes = v.at !== undefined || v.file !== undefined || v.patch !== undefined;
  if (verb === "update" ? !changes || (v.file && v.patch) : changes || v["dry-run"])
    throw new UsageError(
      verb === "update"
        ? `edits update needs --at, or a change (-f or --patch, one of them), or both\n${USAGE}`
        : `--at, -f, --patch and --dry-run go with edits update\n${USAGE}`,
    );
  if (v.all && verb !== "list") throw new UsageError(`--all goes with edits list\n${USAGE}`);
  if (v.at !== undefined && Number.isNaN(Date.parse(v.at)))
    throw new UsageError(`--at ${v.at} is no time: use one with its offset, 2026-12-31T18:00:00Z`);
  let change: Record<string, unknown> | undefined;
  if (v.file !== undefined || v.patch !== undefined) {
    try {
      change = JSON.parse(
        v.file !== undefined ? readFileSync(v.file, "utf8") : (v.patch as string),
      );
    } catch (e) {
      throw new UsageError(`The change (-f or --patch) is not JSON: ${(e as Error).message}`);
    }
    if (!change || typeof change !== "object" || Array.isArray(change))
      throw new UsageError("The change (-f or --patch) must be a JSON object");
  }
  return {
    name: "broadcast edits",
    verb,
    id,
    all: v.all,
    ...(v.at !== undefined && { at: new Date(v.at).toISOString() }),
    ...(change && { change }),
    dryRun: v["dry-run"],
    json: v.json,
    ...(v["api-url"] && { apiUrl: v["api-url"] }),
  };
}
const read = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      all: { type: "boolean", default: false },
      at: { type: "string" },
      file: { type: "string", short: "f" },
      patch: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      "api-url": { type: "string" },
    },
  });
