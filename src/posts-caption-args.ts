// The options of `indrava posts caption`.
import { parseArgs } from "node:util";
import { UsageError } from "#/args-error.ts";

export type Caption = { id: string; channels: string[]; json: boolean; apiUrl?: string };

export function captionArgs(argv: string[]): Caption & { name: "posts caption" } {
  const usage = "Usage: indrava posts caption <post-id> [--channel <id|platform|@handle> ...]";
  let parsed: ReturnType<typeof read>;
  try {
    parsed = read(argv);
  } catch (e) {
    throw new UsageError(`${(e as Error).message}\n${usage}`);
  }
  const { values: v, positionals } = parsed;
  if (positionals.length !== 1) throw new UsageError(usage);
  return {
    name: "posts caption",
    id: positionals[0] as string,
    channels: v.channel.flatMap((c) => c.split(",")).filter(Boolean),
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
      json: { type: "boolean", default: false },
      "api-url": { type: "string" },
    },
  });
