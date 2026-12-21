// Local presets (~/.config/indrava/presets.json) and server sets: a name, a tag (`@proxies`) or an alias (`@big`).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { UsageError } from "#/args-error.ts";

export const presetFile = join(
  process.platform === "win32"
    ? join(process.env.APPDATA ?? homedir(), "indrava")
    : join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "indrava"),
  "presets.json",
);

/** `presets`: create flags by name. `aliases`: `@name` to a tag or a fixed list of servers. */
export type PresetFile = {
  presets: Record<string, Record<string, string | string[]>>;
  aliases: Record<string, { tag?: string; servers?: string[]; minMembers?: number }>;
};
// the flags a preset may carry: how a campaign behaves, never which file or when
export const PRESET_FLAGS = [
  "hold",
  "until",
  "on-release",
  "reason",
  "confirm",
  "lead",
  "timeout",
  "on-timeout",
  "notify",
  "spread",
  "spread-order",
  "tz",
] as const;

export function loadPresets(path = presetFile): PresetFile {
  try {
    const f = JSON.parse(readFileSync(path, "utf8")) as Partial<PresetFile>;
    return { presets: f.presets ?? {}, aliases: f.aliases ?? {} };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { presets: {}, aliases: {} };
    throw new UsageError(`${path}: not readable JSON`);
  }
}

export function writePresets(f: PresetFile, path = presetFile) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(f, null, 2)}\n`);
}

/** The flags in `o` a preset may carry. */
export const presetOf = (o: Record<string, unknown>) =>
  Object.fromEntries(
    PRESET_FLAGS.flatMap((k) => (o[k] === undefined ? [] : [[k, o[k]]])),
  ) as PresetFile["presets"][string];

/** Fills the flags not given from the named preset (a flag typed on the line wins). */
export function applyPreset(o: Record<string, unknown>, name: string, f: PresetFile) {
  const p = f.presets[name];
  if (!p) throw new UsageError(`No preset "${name}" (indrava campaign preset list)`);
  for (const [k, v] of Object.entries(p)) if (o[k] === undefined) o[k] = v;
}

type Found = {
  name: string;
  key?: string | null;
  server?: string;
  tags?: string[];
  serverMemberCount?: number | null;
};
type Finder = (text: string) => Promise<Found[]>;

/** Names stay as written; `@tag` is every server with that tag; `@alias` is its tag or list from presets.json. */
export async function resolveServers(
  words: string[],
  find: Finder,
  aliases: PresetFile["aliases"],
): Promise<string[]> {
  const out: string[] = [];
  for (const w of words) {
    if (!w.startsWith("@")) {
      out.push(w);
      continue;
    }
    const a = aliases[w] ?? aliases[w.slice(1)];
    if (a?.servers) {
      out.push(...a.servers);
      continue;
    }
    // an alias with only minMembers is every server that big (find("") lists all)
    const tag = a ? a.tag : w.slice(1);
    const hits = (await find(tag ?? "")).filter(
      (s) =>
        (!tag || s.tags?.some((t) => t.toLowerCase() === tag.toLowerCase())) &&
        (s.serverMemberCount ?? 0) >= (a?.minMembers ?? 0),
    );
    if (!hits.length) throw new UsageError(`No server matches ${w}`);
    out.push(...hits.map((s) => s.key ?? s.name));
  }
  return [...new Set(out)];
}
