// `indrava completion bash|zsh|fish` prints a script; it asks `indrava __complete <kind>` for names
// (campaigns, servers, roles), which answers from the API and keeps the answer for a minute.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CampaignCmd } from "#/campaign-args.ts";
import { loadPresets } from "#/campaign-presets.ts";
import { sdk } from "#/session.ts";

const TTL = 60_000;
const WORDS =
  "campaign servers notify calendar completion posts channels media analytics broadcast codes partners login doctor version help";
const SUB =
  "create list status timeline logs diff export move pause resume cancel update hold release add remove confirm reject snooze undo-edit clone share shares unshare simulate preset edit unhold promote versions restore";

export function script(shell: string): string {
  const ask = "indrava __complete";
  if (shell === "fish")
    return [
      `complete -c indrava -f -n "__fish_use_subcommand" -a "${WORDS}"`,
      `complete -c indrava -f -n "__fish_seen_subcommand_from campaign" -a "${SUB}"`,
      `complete -c indrava -f -n "__fish_seen_subcommand_from campaign; and __fish_seen_subcommand_from ${SUB}" -a "(${ask} campaigns)"`,
      `complete -c indrava -f -n "__fish_seen_subcommand_from servers" -a "(${ask} servers)"`,
      "",
    ].join("\n");
  if (shell === "zsh")
    return `#compdef indrava
_indrava() {
  local -a w
  case $words[2] in
    campaign) if (( CURRENT == 3 )); then w=(${SUB}); else w=(\${(f)"$(${ask} campaigns 2>/dev/null)"} \${(f)"$(${ask} servers "$words[CURRENT]" 2>/dev/null)"}); fi ;;
    servers) w=(\${(f)"$(${ask} servers "$words[CURRENT]" 2>/dev/null)"}) ;;
    *) w=(${WORDS}) ;;
  esac
  compadd -- $w
}
compdef _indrava indrava
`;
  return `_indrava() {
  local cur=\${COMP_WORDS[COMP_CWORD]} w
  case \${COMP_WORDS[1]} in
    campaign) if [ "$COMP_CWORD" -eq 2 ]; then w="${SUB}"; else w="$(${ask} campaigns 2>/dev/null; ${ask} servers "$cur" 2>/dev/null)"; fi ;;
    servers) w="$(${ask} servers "$cur" 2>/dev/null)" ;;
    *) w="${WORDS}" ;;
  esac
  COMPREPLY=($(compgen -W "$w" -- "$cur"))
}
complete -F _indrava indrava
`;
}

/** Names of one kind, from a cache file no older than a minute (`now`, `cacheDir` are for tests). */
export async function names(
  kind: string,
  prefix: string,
  src: Record<string, (p: string) => Promise<string[]>>,
  cacheDir = join(tmpdir(), "indrava-complete"),
  now = Date.now(),
): Promise<string[]> {
  const file = join(cacheDir, `${kind}-${prefix.replace(/\W/g, "_")}.json`);
  try {
    const c = JSON.parse(readFileSync(file, "utf8")) as { at: number; v: string[] };
    if (now - c.at < TTL) return c.v;
  } catch {}
  const v = [...new Set(await (src[kind] ?? (async () => []))(prefix))];
  try {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(file, JSON.stringify({ at: now, v }));
  } catch {}
  return v;
}

const sources = (apiUrl: string): Record<string, (p: string) => Promise<string[]>> => ({
  campaigns: async () =>
    (await sdk(apiUrl).campaign.list({ limit: 100 })).map((c) => String(c.slug ?? c.name)),
  servers: async (p) => [
    ...Object.keys(loadPresets().aliases),
    ...(p ? (await sdk(apiUrl).servers.find(p)).map((s) => String(s.key ?? s.name)) : []),
  ],
  roles: async () => {
    const all = await sdk(apiUrl).request<{ roles?: { name: string }[] }[]>(
      "GET",
      "/broadcasts/partners",
    );
    return all.flatMap((p) => (p.roles ?? []).map((r) => r.name));
  },
});

export async function complete(c: CampaignCmd, apiUrl: string) {
  let out: string[] = [];
  try {
    out = await names(c.verb, c.args[0] ?? "", sources(apiUrl));
  } catch {} // completion never prints an error into the shell
  return { data: out, lines: out };
}

export const completion = (c: CampaignCmd) => ({
  data: { shell: c.verb },
  lines: [script(c.verb)],
});
