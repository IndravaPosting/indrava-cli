import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parse } from "yaml";
import { UsageError } from "#/args-error.ts";
import type { Command } from "#/args-types.ts";
import { api } from "#/session.ts";

type SetRow = { id: string; name: string; channelIds: string[] };
type Change = {
  id?: string | null;
  added?: string[];
  alreadyIn?: string[];
  removed?: string[];
  notIn?: string[];
  templates?: { channelId: string; template: string; leftOut?: string[] }[];
  scheduledPosts?: { count: number; postIds: string[] };
  applied?: {
    postId: string;
    ok: boolean;
    added?: { channelId: string }[];
    refused?: { channelId: string; reason: string }[];
    removed?: string[];
    notRemoved?: { channelId: string; reason: string }[];
    error?: { message: string };
  }[];
  dryRun?: boolean;
};

export const SET_TEMPLATES =
  "No set templates. A set template is the starter content the web composer loads when a set is picked; API and CLI posts do not use it: they use each channel's post template (indrava channel-templates list).";

/** A set by its id, or by its name when exactly one set has that name. */
export const setId = async (apiUrl: string, word: string) => (await findSet(apiUrl, word)).id;

/** One row by its id, 8 or more characters of it, or its name; several fits are refused. */
function pick<T extends { id: string; name: string }>(rows: T[], word: string, kind: string): T {
  const byId = rows.find((r) => r.id === word);
  if (byId) return byId;
  const short = word.length >= 8 ? rows.filter((r) => r.id.startsWith(word.toLowerCase())) : [];
  const fits = short.length ? short : rows.filter((r) => r.name === word);
  if (fits.length !== 1)
    throw new UsageError(
      fits.length
        ? `${fits.length} ${kind}s fit "${word}": use a whole id (${fits.map((r) => r.id).join(", ")})`
        : `No ${kind} "${word}" (indrava ${kind === "client" ? "clients" : "channel-sets"} list)`,
    );
  return fits[0] as T;
}

async function findSet(apiUrl: string, word: string): Promise<SetRow> {
  return pick(await api<SetRow[]>(apiUrl, "GET", "/sets"), word, "channel set");
}

/**
 * channel-sets delete <set>. Asked as `remove <set>` with no channel (one forgotten word away
 * from taking a channel out) it deletes only after a yes: --yes, or y on a terminal.
 */
async function deleteSet(cmd: Command & { name: "channel-sets" }, apiUrl: string) {
  const set = await findSet(apiUrl, cmd.set);
  const n = set.channelIds.length;
  const what = `channel set "${set.name}" (${set.id}, ${n} channel${n === 1 ? "" : "s"})`;
  if (cmd.dryRun)
    return { data: { id: set.id, dryRun: true }, lines: [`Dry run: would delete ${what}`] };
  if (cmd.confirm && !cmd.yes) {
    const said = `"channel-sets remove ${cmd.set}" names no channel: it would delete the whole ${what}.`;
    if (!process.stdin.isTTY)
      throw new UsageError(
        `${said}\nNothing was deleted. To delete the set: indrava channel-sets delete ${cmd.set} (or add --yes). To take channels out: indrava channel-sets remove ${cmd.set} <channel-id> ...`,
      );
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    const answer = await rl.question(`${said} Delete it? [y/N] `);
    rl.close();
    if (!/^y(es)?$/i.test(answer.trim())) throw new UsageError("Stopped: nothing was deleted");
  }
  await api(apiUrl, "DELETE", `/sets/${encodeURIComponent(set.id)}`);
  return { data: { id: set.id, deleted: true }, lines: [`Deleted ${what}`] };
}

/** What a change to a set did, and what it means for the scheduled posts made from the set. */
export function changeLines(d: Change): string[] {
  const said = (label: string, ids: string[] | undefined) =>
    ids?.length ? [`${label}: ${ids.join(", ")}`] : [];
  const changed = !!(d.added?.length || d.removed?.length);
  const count = d.scheduledPosts?.count ?? 0;
  const posts = `${count} scheduled post${count === 1 ? " was" : "s were"} made from this set`;
  return [
    ...(d.dryRun ? ["Dry run: nothing was changed"] : []),
    ...said(d.dryRun ? "Would add" : "Added", d.added),
    ...said("Already in the set", d.alreadyIn),
    ...said(d.dryRun ? "Would remove" : "Removed", d.removed),
    ...said("Not in the set", d.notIn),
    ...(d.templates ?? []).map(
      (t) =>
        `${t.channelId}: template ${t.template}${t.leftOut?.length ? ` (settings its platform does not take, left out: ${t.leftOut.join(", ")})` : ""}`,
    ),
    ...(d.applied
      ? [`${posts}:`, ...d.applied.map(postLine)]
      : count && changed
        ? [
            `${posts}; ${[d.added?.length && "add the new channel to them", d.removed?.length && "take the removed channel off them"].filter(Boolean).join(" and ")}? (--apply-to-scheduled, with --dry-run to list what would happen)`,
          ]
        : count
          ? [posts]
          : []),
  ];
}

const postLine = (p: NonNullable<Change["applied"]>[number]) =>
  `  ${p.postId}: ${
    p.ok
      ? [
          p.added?.length && `added ${p.added.map((a) => a.channelId).join(", ")}`,
          ...(p.refused ?? []).map((r) => `refused ${r.channelId} (${r.reason})`),
          p.removed?.length && `removed ${p.removed.join(", ")}`,
          ...(p.notRemoved ?? []).map((r) => `kept ${r.channelId} (${r.reason})`),
        ]
          .filter(Boolean)
          .join("; ") || "nothing to change"
      : `refused: ${p.error?.message}`
  }`;

type Tpl = {
  text: string | null;
  title: string | null;
  firstComment: string | null;
  settings: Record<string, unknown>;
};
type Defaults = {
  templateChannelId: string | null;
  templates: { default?: Tpl; providers?: Record<string, Tpl> } | null;
  announce: string[] | null;
};

/** The set's starting templates, one line each, in the order a channel added to it is given one. */
export function templateLines(d: Pick<Defaults, "templates" | "templateChannelId">): string[] {
  const lines = [
    ...Object.entries(d.templates?.providers ?? {}).map(([p, t]) => `${p}\t${JSON.stringify(t)}`),
    ...(d.templates?.default ? [`default\t${JSON.stringify(d.templates.default)}`] : []),
    ...(d.templateChannelId ? [`template channel\t${d.templateChannelId}`] : []),
  ];
  return lines.length
    ? lines
    : ["No default template: a channel added to the set keeps its platform's built-in one"];
}

const announceLine = (ids: string[] | null) =>
  ids
    ? `Posts made by an API key without announce go to: ${ids.join(", ")}`
    : "No default announcement";

/** channel-sets template|announce <set> …, clients announce <client> … */
async function defaults(cmd: Command & { name: "channel-sets" }, apiUrl: string) {
  const announce = cmd.channels[0] === "none" ? null : cmd.channels;
  // the server's dry run: it checks everything and answers what would be stored
  const dry = cmd.dryRun ? { dryRun: true } : {};
  const said = (lines: string[]) =>
    cmd.dryRun ? ["Dry run: nothing was changed", ...lines] : lines;
  if (cmd.client) {
    const all = await api<{ id: string; name: string }[]>(apiUrl, "GET", "/clients");
    const client = pick(all, cmd.set, "client");
    // the route renames too: the name goes back as it is
    const data = await api(apiUrl, "POST", "/clients", {
      id: client.id,
      name: client.name,
      announce,
      ...dry,
    });
    return { data, lines: said([announceLine(announce)]) };
  }
  const id = await setId(apiUrl, cmd.set);
  const put = (body: object) =>
    api<Defaults>(apiUrl, "PUT", `/sets/${encodeURIComponent(id)}`, { ...body, ...dry });
  if (cmd.verb === "announce") {
    const data = await put({ announce });
    return { data, lines: said([announceLine(data.announce)]) };
  }
  let template: Tpl | null | undefined;
  if (cmd.clear) template = null;
  else if (cmd.file) template = parse(readFileSync(cmd.file, "utf8")) as Tpl;
  else if (cmd.templateFrom) {
    const from = encodeURIComponent(cmd.templateFrom);
    const t = await api<Tpl & { source: string }>(apiUrl, "GET", `/channels/${from}/template`);
    if (t.source !== "channel")
      throw new UsageError(
        `Channel ${cmd.templateFrom} has no template of its own to copy (indrava channel-templates get ${cmd.templateFrom})`,
      );
    template = { text: t.text, title: t.title, firstComment: t.firstComment, settings: t.settings };
  }
  if (template === undefined) {
    const sets = await api<(SetRow & Defaults)[]>(apiUrl, "GET", "/sets");
    const data = sets.find((s) => s.id === id) as SetRow & Defaults;
    return { data, lines: templateLines(data) };
  }
  const data = await put({
    templates: cmd.provider ? { providers: { [cmd.provider]: template } } : { default: template },
  });
  return { data, lines: said(templateLines(data)) };
}

/** channel-sets add|remove <set> <channel…>, delete <set> */
export async function channelSets(cmd: Command & { name: "channel-sets" }, apiUrl: string) {
  if (cmd.verb === "template" || cmd.verb === "announce") return defaults(cmd, apiUrl);
  if (cmd.verb === "delete") return deleteSet(cmd, apiUrl);
  const id = await setId(apiUrl, cmd.set);
  const data = await api<Change>(
    apiUrl,
    cmd.verb === "add" ? "POST" : "DELETE",
    `/sets/${encodeURIComponent(id)}/channels`,
    {
      channelIds: cmd.channels,
      ...(cmd.templateFrom && { templateFrom: cmd.templateFrom }),
      ...(cmd.applyToScheduled && { applyToScheduled: true }),
      // the server's dry run: it answers what would happen to the set and to each post
      ...(cmd.dryRun && { dryRun: true }),
    },
  );
  return { data, lines: changeLines(data) };
}

type Template = {
  source: string;
  text: string | null;
  shortText?: string | null;
  title: string | null;
  firstComment: string | null;
  rule?: string;
};

/** Lines of its own for the answer of a generic command, when it has them. */
export function ownLines(id: string, data: unknown): string[] | undefined {
  if (id === "channelSets.save")
    return [
      ...((data as Change).id ? [(data as Change).id as string] : []),
      ...changeLines(data as Change),
    ];
  if (id === "setTemplates.list" && Array.isArray(data) && !data.length) return [SET_TEMPLATES];
  const t = data as Template;
  if (id === "channelTemplates.get" && t.source === "default")
    return [
      "source\tdefault (the channel has no template of its own: its platform's built-in one applies)",
      `text\t${JSON.stringify(t.text)}`,
      ...(t.shortText ? [`shortText\t${JSON.stringify(t.shortText)}`] : []),
      `title\t${JSON.stringify(t.title)}`,
      `firstComment\t${JSON.stringify(t.firstComment)}`,
      ...(t.rule ? [`rule\t${t.rule}`] : []),
    ];
  return undefined;
}

/**
 * channels list: adds each channel's `sets` (id and name) and `template` (`own` or `default`).
 * A credential that may not read sets or templates gets the list without them.
 */
export async function withSets(apiUrl: string, channels: Record<string, unknown>[]) {
  try {
    const [sets, templates] = await Promise.all([
      api<SetRow[]>(apiUrl, "GET", "/sets"),
      api<{ channelId: string; source: string }[]>(apiUrl, "GET", "/channels/templates"),
    ]);
    for (const c of channels) {
      c.sets = sets
        .filter((s) => s.channelIds.includes(String(c.id)))
        .map((s) => ({ id: s.id, name: s.name }));
      const source = templates.find((t) => t.channelId === c.id)?.source;
      c.template = source ? (source === "channel" ? "own" : "default") : null;
    }
  } catch (e) {
    console.error(`sets and templates left out: ${(e as Error).message}`);
  }
}

/** A table cell of channels list: a plain value, or the names of the sets. */
export const listCell = (v: unknown): string =>
  Array.isArray(v)
    ? v.map((s: { name?: string }) => s.name ?? String(s)).join(", ") || "-"
    : v === null || v === undefined || typeof v === "object"
      ? "-"
      : String(v);
