// indrava broadcast ...: one file that plans, previews, sends, edits and exports a partner broadcast.
import { existsSync, readFileSync, statSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { UsageError } from "#/args-error.ts";
import type { Broadcast, Unsend } from "#/broadcast-args.ts";
import { codeLines, fillCode, suggestCodes } from "#/broadcast-codes.ts";
import { draw, type File, page, type Shown } from "#/discord-html.ts";
import {
  bodyOf,
  changes,
  editOf,
  emptyValues,
  type Files,
  filesOf,
  isCard,
  keyOf,
  load,
  type Manifest,
  messages,
  type Part,
  type Sent,
  stable,
  toYaml,
  uncarded,
  wire,
} from "#/manifest.ts";
import { upload } from "#/prepared.ts";
import { clientId } from "#/request-helpers.ts";
import { api } from "#/session.ts";

type Group = { id: string; name: string; channelId: string | null; test: boolean };
type Problem = { message: string; severity?: string; code?: string; part?: number };
type Server = {
  serverName: string;
  picked: string[];
  skipped: { partnerKey: string; reason: string }[];
};
type Send = { partIndex: number; status: string; partnerName: string | null; error: string | null };
type Answer = { data: unknown; lines: string[]; code?: number };
type Follow = (id: string) => Promise<{ data: unknown; lines: string[]; code: number }>;

async function ask(question: string, yes: boolean): Promise<void> {
  if (yes) return;
  if (!process.stdin.isTTY)
    throw new UsageError(`${question}\nNo terminal to ask: add --yes to go ahead`);
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const answer = await rl.question(`${question} Go ahead? [y/N] `);
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) throw new UsageError("Stopped: nothing was sent");
}

/** The group the file names; with --test the test group, which can reach test partners only. */
export function groupFor(
  m: Manifest,
  groups: Group[],
  test: boolean,
): Group & { channelId: string } {
  const named = (name: string) => {
    const found = groups.filter(
      (g) => g.id === name || g.name.toLowerCase() === name.toLowerCase(),
    );
    if (found.length !== 1)
      throw new UsageError(
        found.length
          ? `Several groups are named ${name}: use the id`
          : `No group named ${name} (groups: ${groups.map((g) => g.name).join(", ")})`,
      );
    return found[0] as Group;
  };
  let g: Group;
  if (!test) g = named(m.group);
  else if (m.testGroup) g = named(m.testGroup);
  else {
    const tests = groups.filter((x) => x.test);
    if (tests.length !== 1)
      throw new UsageError(
        tests.length
          ? `Several test groups (${tests.map((x) => x.name).join(", ")}): name one as testGroup in the file`
          : "No test group: make a group with test on, or name one as testGroup in the file",
      );
    g = tests[0] as Group;
  }
  if (test && !g.test)
    throw new UsageError(
      `${g.name} is not marked as a test group, so a test could reach real partners: run "indrava broadcasts groups patch ${g.id} --test true" first`,
    );
  if (!g.channelId) throw new UsageError(`${g.name} has no channel to send through`);
  return g as Group & { channelId: string };
}

async function uploaded(apiUrl: string, m: Manifest): Promise<Files> {
  const { media, pictures } = filesOf(m);
  const gone = [...media, ...pictures].filter((f) => !existsSync(f) || !statSync(f).isFile());
  if (gone.length) throw new UsageError(`Missing files:\n${gone.map((f) => `  ${f}`).join("\n")}`);
  const out: Files = { media: {}, pictures: {} };
  // one after the other: the upload cache is one file
  for (const f of media) out.media[f] = await upload(apiUrl, f, true);
  for (const f of pictures) {
    const id = await upload(apiUrl, f, true);
    const { publicUrl } = await api<{ publicUrl?: string }>(apiUrl, "GET", `/media/${id}`);
    if (!publicUrl) throw new UsageError(`${f}: this API gives no lasting address for a picture`);
    out.pictures[f] = publicUrl;
  }
  return out;
}

type Ready = {
  m: Manifest;
  files: Files;
  group: Group & { channelId: string };
  to: { channelId: string; clientId?: string; test: boolean };
};
async function ready(cmd: Broadcast, apiUrl: string, test: boolean): Promise<Ready> {
  const m = load(cmd.file as string, (p) => readFileSync(p, "utf8"), cmd.vars);
  const group = groupFor(m, await api<Group[]>(apiUrl, "GET", "/broadcasts/groups"), test);
  const [files, client] = await Promise.all([
    uploaded(apiUrl, m),
    m.client ? clientId(apiUrl, m.client) : undefined,
  ]);
  return {
    m,
    files,
    group,
    to: { channelId: group.channelId, test, ...(client && { clientId: client }) },
  };
}

/** Everything that would stop or spoil the send: the parts, then each edit and reply as it would be. */
async function check(apiUrl: string, { m, files, group, to }: Ready) {
  const versions: { where: string; parts: Part[] }[] = [
    { where: "", parts: m.parts },
    ...m.edits.map((e) => ({
      where: `edit ${e.id}: `,
      parts: m.parts.map((p, i) => (i === e.part ? { ...e.change, delay: p.delay } : p)),
    })),
    ...m.replies.map((r) => ({ where: `reply ${r.id}: `, parts: [r.message] })),
  ];
  const emoji = messages(m).some(({ part }) =>
    /\{emoji:|<a?:\w+:\d+>/.test(JSON.stringify([part.text, part.embeds, part.buttons, part.look])),
  );
  const [partners, plan, ...answers] = await Promise.all([
    emoji
      ? api<{ key: string; externalEmoji?: string }[]>(apiUrl, "GET", "/broadcasts/partners")
      : [],
    api<{ servers: Server[]; refused: string[] }>(apiUrl, "POST", "/broadcasts/preview", {
      dryRun: true,
      groupId: group.id,
      ...(to.test && { audience: "test" }),
    }),
    ...versions.map((v) =>
      api<Problem[] | { problems: Problem[] }>(
        apiUrl,
        "POST",
        "/posts/validate",
        bodyOf(m, v.parts, to, files),
      ),
    ),
  ]);
  const found = answers.flatMap((a, i) =>
    (Array.isArray(a) ? a : a.problems).map((p) => ({
      ...p,
      message: `${versions[i]?.where}${p.part === undefined || i ? "" : `part ${m.parts[p.part]?.id}: `}${p.message}${p.code === "first_live_needs_confirm" ? " (in the file: settings: { confirm: true })" : ""}`,
    })),
  );
  // an unchanged part says the same in every edit
  const seen = new Set<string>();
  const problems = found.filter((p) => {
    const key = p.message.replace(/^(edit|reply|part) [^:]+: /, "");
    return seen.has(key) ? false : !!seen.add(key);
  });
  problems.push(...emptyValues(m).map((message) => ({ message, severity: "error" })));
  problems.push(
    ...plan.refused.map((name) => ({
      message: `a test send would reach the live partner ${name}: mark it as a test partner or take it out of the group`,
      severity: "error",
    })),
  );
  problems.push(
    ...m.edits
      .filter((e) => isCard(m.parts[e.part] as Part) && !isCard(e.change))
      .map((e) => ({ message: `edit ${e.id}: ${NO_WAY_BACK}`, severity: "error" })),
  );
  const picked = new Set(plan.servers.flatMap((s) => s.picked));
  if (!picked.size)
    problems.push({
      message: `${group.name} reaches no partner: each one is left out, or the group is empty`,
      severity: "error",
    });
  for (const [state, what] of [
    [
      "no",
      "do not show custom emoji: {emoji:name|fallback} shows its fallback, a pasted one its name",
    ],
    [
      "unknown",
      "may not show custom emoji (not known yet: indrava broadcasts check --group <id> learns it where the bot is in the server): write {emoji:name|fallback}",
    ],
  ] as const) {
    const keys = partners.filter((p) => picked.has(p.key) && p.externalEmoji === state);
    if (keys.length)
      problems.push({
        message: `${keys.length} partner(s) ${what} (${keys.map((p) => p.key).join(", ")})`,
        severity: "info",
      });
  }
  // each server's code, window and discount as the file would mint them (nothing is minted)
  const codes = await suggestCodes(apiUrl, m, group.id, to.test);
  problems.push(...codeLines(codes).problems);
  return { servers: plan.servers, codes, problems, errors: problems.filter(isError) };
}
const NO_WAY_BACK =
  "Discord never turns a sent card back into a classic message: keep layout: card (or blocks), or unsend and send again";
const isError = (p: Problem) => (p.severity ?? "error") === "error";
const say = (p: Problem) =>
  `${isError(p) ? "ERROR" : (p.severity ?? "").toUpperCase()}\t${p.message}`;

function planLines(r: Ready, c: Awaited<ReturnType<typeof check>>): string[] {
  const picked = c.servers.flatMap((s) => s.picked);
  const line = (p: Part) =>
    [
      `  ${p.id}`,
      p.delay ? `${p.delay}s later` : "",
      p.media.length ? `${p.media.length} file${p.media.length > 1 ? "s" : ""}` : "",
      p.embeds.length ? `${p.embeds.length} embed${p.embeds.length > 1 ? "s" : ""}` : "",
      Array.isArray(p.look.blocks) ? `${p.look.blocks.length} blocks` : "",
      p.look.pollOptions ? "poll" : "",
      p.buttons.length ? `${p.buttons.length} button${p.buttons.length > 1 ? "s" : ""}` : "",
      p.text.split("\n")[0]?.slice(0, 60) ?? "",
    ]
      .filter(Boolean)
      .join("\t");
  return [
    `${r.m.name} → ${r.group.name}${r.to.test ? " (test)" : ""}: ${picked.length} partner${picked.length === 1 ? "" : "s"}${picked.length ? ` (${picked.join(", ")})` : ""}`,
    ...r.m.parts.map(line),
    ...r.m.edits.map(
      (e) => `  edit ${e.id}\t${e.at ?? "when you run it"}\tpart ${r.m.parts[e.part]?.id}`,
    ),
    ...r.m.replies.map(
      (x) => `  reply ${x.id}\t${x.at ?? "when you run it"}\tto part ${r.m.parts[x.part]?.id}`,
    ),
    ...c.servers.flatMap((s) => s.skipped.map((x) => `SKIP\t${x.partnerKey}\t${x.reason}`)),
    ...codeLines(c.codes).lines,
    ...c.problems.map(say),
    c.errors.length ? `${c.errors.length} to fix: nothing would be sent` : "Ready to send",
  ];
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
/** The first object in `v`, depth first, that `ok` accepts. */
const find = (
  v: unknown,
  ok: (o: Record<string, unknown>) => boolean,
): Record<string, unknown> | undefined => {
  if (isObj(v) && ok(v)) return v;
  for (const x of isObj(v) ? Object.values(v) : Array.isArray(v) ? v : []) {
    const hit = find(x, ok);
    if (hit) return hit;
  }
  return undefined;
};

/** The partner a preview shows when none is named: the group's only one. */
async function onlyPartner(apiUrl: string, r: Ready): Promise<string> {
  const { servers } = await api<{ servers: Server[] }>(apiUrl, "POST", "/broadcasts/preview", {
    dryRun: true,
    groupId: r.group.id,
    ...(r.to.test && { audience: "test" }),
  });
  const keys = servers.flatMap((s) => s.picked);
  if (keys.length !== 1)
    throw new UsageError(
      `--partner <key> says whose message to show${keys.length ? ` (${keys.join(", ")})` : ""}`,
    );
  return keys[0] as string;
}

const one = <T extends { id: string }>(list: T[], what: string, pick?: string): T => {
  const found = pick ? list.find((x) => x.id === pick) : list.length === 1 ? list[0] : undefined;
  if (!found)
    throw new UsageError(
      list.length
        ? `Say which ${what} with --id (${list.map((x) => x.id).join(", ")})`
        : `The file has no ${what}`,
    );
  return found;
};
const getPost = (apiUrl: string, id: string) =>
  api<Sent>(apiUrl, "GET", `/posts/${encodeURIComponent(id)}`);

type EditResult = { partnerId: string; partIndex: number; status: string; reason?: string };
const edited = (results: EditResult[]) => {
  const failed = results.filter((r) => r.status === "failed");
  return {
    lines: [
      `${results.filter((r) => r.status === "edited").length} of ${results.length} messages edited`,
      ...failed.map((r) => `FAILED\tpart ${r.partIndex + 1}\t${r.partnerId}\t${r.reason ?? ""}`),
    ],
    code: failed.length ? 1 : 0,
  };
};

/** The timed edits and replies of a sent post; what is already scheduled is left as it is. */
async function timed(apiUrl: string, r: Ready, postId: string): Promise<string[]> {
  const lines: string[] = [];
  const now = Date.now();
  const path = `/broadcasts/posts/${postId}/scheduled-edits`;
  const waiting = r.m.edits.some((e) => e.at)
    ? await api<{ at: string; partIndex?: number }[]>(apiUrl, "GET", path)
    : [];
  for (const e of r.m.edits) {
    if (!e.at) lines.push(`Edit ${e.id}: run "indrava broadcast edit" when you want it`);
    else if (+new Date(e.at) <= now) lines.push(`Edit ${e.id}: ${e.at} has passed, left out`);
    else if (
      waiting.some((w) => +new Date(w.at) === +new Date(e.at as string) && w.partIndex === e.part)
    )
      lines.push(`Edit ${e.id}: already scheduled for ${e.at}`);
    else {
      await api(apiUrl, "POST", path, { at: e.at, ...wholePart(r.m, e, r.files) });
      lines.push(`Edit ${e.id}: scheduled for ${e.at}`);
    }
  }
  for (const x of r.m.replies) {
    if (!x.at) lines.push(`Reply ${x.id}: run "indrava broadcast reply" when you want it`);
    else if (+new Date(x.at) <= now) lines.push(`Reply ${x.id}: ${x.at} has passed, left out`);
    else {
      const { id } = await reply(apiUrl, r, postId, x, { action: "schedule", scheduledAt: x.at });
      lines.push(`Reply ${x.id}: scheduled for ${x.at} as ${id}`);
    }
  }
  return lines;
}
/** The edit-all body of one of the file's edits; its files only when it changes them. */
const wholePart = (
  m: Manifest,
  { part: partIndex, change }: Manifest["edits"][number],
  files: Files,
) => {
  const { part, own } = wire(change, files);
  const swaps = stable(change.media) !== stable(m.parts[partIndex]?.media);
  const { embeds = [], buttons = [], ...look } = own as Record<string, unknown>;
  return {
    partIndex,
    parts: [{ text: part.text, ...(swaps && { mediaIds: part.mediaIds }) }],
    embeds,
    buttons,
    ...(Object.keys(look).length && { partSettings: look }),
  };
};
function reply(
  apiUrl: string,
  r: Ready,
  postId: string,
  x: Manifest["replies"][number],
  when: Record<string, unknown>,
  again = "",
) {
  const body = bodyOf(r.m, [x.message], r.to, r.files, {
    ...x.settings,
    replyToPostId: postId,
    replyPartIndex: x.part,
    // the post's codes are minted already: a reply mints none
    codes: undefined,
  });
  const idempotencyKey = keyOf(r.m, `reply-${x.id}`, body, again);
  return api<{ id: string }>(apiUrl, "POST", "/posts", { ...body, ...when, idempotencyKey });
}

export async function broadcast(cmd: Broadcast, apiUrl: string, follow: Follow): Promise<Answer> {
  const again = cmd.again ? new Date().toISOString() : "";
  if (cmd.verb === "export") {
    const [post, groups] = await Promise.all([
      getPost(apiUrl, cmd.post as string),
      api<Group[]>(apiUrl, "GET", "/broadcasts/groups"),
    ]);
    const group = groups.find((g) => g.channelId === post.targets[0]?.channelId);
    if (!group || post.targets.length !== 1)
      throw new UsageError("This post is no partner broadcast of one group");
    const client = post.clientId
      ? (await api<{ id: string; name: string }[]>(apiUrl, "GET", "/clients")).find(
          (c) => c.id === post.clientId,
        )?.name
      : undefined;
    const yaml = toYaml(post, group.name, client);
    return { data: { manifest: yaml }, lines: [yaml.trimEnd()] };
  }

  if (cmd.verb === "schema") {
    // the API reference is the one source: its card block, as the API checks it
    const doc = await api<unknown>(apiUrl, "GET", "/openapi.json");
    if (cmd.codes) {
      const codes = find(doc, (o) => isObj(o.properties) && "codePattern" in o.properties);
      if (!codes) throw new UsageError("This API's reference has no codes object");
      return {
        data: { codes },
        lines: [
          "The `codes:` key of a broadcast file (a code program); only `provider` is required.",
          JSON.stringify(codes, null, 2),
        ],
      };
    }
    const block = find(doc, (o) => isObj(o.properties) && "collapsible" in o.properties);
    if (!block) throw new UsageError("This API's reference has no card blocks");
    return {
      data: { block },
      lines: [
        'A card block is keyed by its kind, one kind per block: { text: ... }, { gallery: [...] }, not { type: "text" }.',
        "In a broadcast file a picture or video is a path (uploaded for you), an https address, or a media id.",
        JSON.stringify(block, null, 2),
      ],
    };
  }

  if (cmd.verb === "preview") {
    const r = await ready(cmd, apiUrl, cmd.test);
    const key = cmd.partner ?? (await onlyPartner(apiUrl, r));
    const partner = await api<{ id: string; username: string | null; avatarUrl: string | null }>(
      apiUrl,
      "GET",
      `/broadcasts/partners/by-key/${encodeURIComponent(key)}`,
    );
    const [suggested] = await suggestCodes(apiUrl, r.m, r.group.id, cmd.test, [partner.id]);
    const roles = r.m.parts.some((p) => p.text.includes("{partner.roles}"));
    const fileOf = async (f: string): Promise<File & { mime: string }> => {
      const x = await api<{ url: string; mime: string; name: string }>(
        apiUrl,
        "GET",
        `/media/${r.files.media[f] ?? f}`,
      );
      return {
        ...x,
        video: x.mime.startsWith("video/"),
        picture: x.mime.startsWith("image/"),
      };
    };
    const shown = await Promise.all(
      r.m.parts.map(async (p, i) => {
        const media = await Promise.all(p.media.map(fileOf));
        const pings =
          (roles ? p.text.includes("{partner.roles}") : i === 0) &&
          !["false", "off"].includes(String(r.m.settings.partnerPings));
        return {
          id: p.id,
          media,
          ...(await api<Shown & { missing: string[]; warning: string | null }>(
            apiUrl,
            "POST",
            "/broadcasts/preview",
            {
              partnerId: partner.id,
              groupId: r.group.id,
              text: fillCode(p.text, suggested),
              partSettings: fillCode({ ...r.m.settings, ...wire(p, r.files).own }, suggested),
              files: media.map(({ name, mime }) => ({ name, mime })),
              values: r.m.values,
              partnerPings: pings,
              ...(r.m.settings.mentions !== undefined && { mentions: r.m.settings.mentions }),
              ...(cmd.test && { audience: "test" }),
            },
          )),
        };
      }),
    );
    const missing = shown.flatMap((s) => s.missing.map((k) => `part ${s.id}: {${k}} has no value`));
    const written =
      cmd.out &&
      (() => {
        const width = cmd.mobile ? 390 : 620;
        const html = page(
          { name: partner.username ?? "Indrava", picture: partner.avatarUrl },
          shown,
          width,
        );
        return draw(html, cmd.out, width);
      })();
    return {
      data: { partner: key, parts: shown, ...(written && { file: written }) },
      lines: [
        ...(written ? [`Wrote ${written}`] : [JSON.stringify(shown, null, 2)]),
        ...missing.map((x) => `ERROR\t${x}`),
      ],
      ...(missing.length && { code: 1 }),
    };
  }

  if (cmd.verb === "plan" || cmd.verb === "send") {
    const r = await ready(cmd, apiUrl, cmd.test);
    const c = await check(apiUrl, r);
    const lines = planLines(r, c);
    if (cmd.verb === "plan" || c.errors.length)
      return {
        data: {
          ready: !c.errors.length,
          test: cmd.test,
          group: r.group.name,
          ...c,
          files: r.files,
        },
        lines,
        ...(c.errors.length && { code: 1 }),
      };
    const reach = c.servers.reduce((n, s) => n + s.picked.length, 0);
    if (!cmd.test) await ask(`This sends ${r.m.name} to ${reach} real partners.`, cmd.yes);
    // --again: a new set of codes under new keys
    const body = bodyOf(r.m, r.m.parts, r.to, r.files, again ? { codesAgain: true } : {});
    const { id } = await api<{ id: string }>(apiUrl, "POST", "/posts", {
      ...body,
      // the same content again on purpose (only a send takes it, not a check)
      ...((again || r.m.allowDuplicate) && { allowDuplicate: true }),
      action: "now",
      idempotencyKey: keyOf(r.m, cmd.test ? "test" : "live", body, again),
    });
    if (!cmd.json) console.error(`Post ${id}: waiting until every part is out`);
    const done = await follow(id);
    const sends = await api<Send[]>(apiUrl, "GET", `/broadcasts/sends?postId=${id}&limit=500`);
    const perPart = r.m.parts.map((p, i) => {
      const mine = sends.filter((s) => s.partIndex === i);
      return {
        part: p.id,
        sent: mine.filter((s) => s.status === "sent").length,
        failed: mine
          .filter((s) => s.status === "failed")
          .map((s) => ({ partner: s.partnerName, error: s.error })),
      };
    });
    const later = done.code ? [] : await timed(apiUrl, r, id);
    return {
      data: { id, test: cmd.test, parts: perPart, later, exitCode: done.code },
      lines: [
        id,
        ...perPart.map((p) => `part ${p.part}\t${p.sent} sent\t${p.failed.length} failed`),
        ...perPart.flatMap((p) =>
          p.failed.map((f) => `FAILED\tpart ${p.part}\t${f.partner}\t${f.error}`),
        ),
        ...done.lines,
        ...later,
        "The same file sent again returns this post; --again sends a new one",
      ],
      code: done.code || (perPart.some((p) => p.failed.length) ? 1 : 0),
    };
  }

  // what is left works on a post that is out: a test post stays with the test group
  const postId = cmd.post as string;
  const post = await getPost(apiUrl, postId);
  const r = await ready(cmd, apiUrl, post.testMode === true);
  if (post.targets[0]?.channelId !== r.to.channelId)
    throw new UsageError(`Post ${postId} did not go to ${r.group.name}`);
  if (cmd.verb === "edit") {
    const e = one(r.m.edits, "edit", cmd.pick);
    await ask(`This edits part ${r.m.parts[e.part]?.id} in every partner's server.`, cmd.yes);
    const results = await api<EditResult[]>(
      apiUrl,
      "POST",
      `/broadcasts/posts/${postId}/edit-all`,
      wholePart(r.m, e, r.files),
    );
    return { data: results, ...edited(results) };
  }
  if (cmd.verb === "reply") {
    const x = one(r.m.replies, "reply", cmd.pick);
    await ask(`This replies to part ${r.m.parts[x.part]?.id} in every partner's server.`, cmd.yes);
    const { id } = await reply(apiUrl, r, postId, x, { action: "now" }, again);
    const done = await follow(id);
    return { data: { id, exitCode: done.code }, lines: [id, ...done.lines], code: done.code };
  }
  // diff | apply
  const diff = changes(r.m, post, r.files);
  const was = (post.targets[0]?.settings?.values ?? {}) as Record<string, unknown>;
  const values = Object.fromEntries(
    Object.entries(r.m.values).filter(([k, v]) => stable(was[k]) !== stable(v)),
  );
  const lines = diff.flatMap((c) =>
    Object.entries(c.fields).flatMap(([k, { from, to }]) => [
      `part ${c.id} ${k}`,
      `- ${stable(from) ?? ""}`,
      `+ ${stable(to) ?? ""}`,
    ]),
  );
  if (Object.keys(values).length) lines.push(`live values start at ${stable(values)} in the file`);
  if (cmd.verb === "diff" || !diff.length)
    return { data: { changes: diff, values }, lines: lines.length ? lines : ["No changes"] };
  const back = uncarded(r.m, post);
  if (back.length) throw new UsageError(`Part ${back.join(", ")}: ${NO_WAY_BACK}`);
  await ask(`${lines.join("\n")}\nThis edits ${diff.length} part(s) in every server.`, cmd.yes);
  const results: EditResult[] = [];
  for (const c of diff)
    results.push(
      ...(await api<EditResult[]>(
        apiUrl,
        "POST",
        `/broadcasts/posts/${postId}/edit-all`,
        editOf(c),
      )),
    );
  return { data: results, ...edited(results) };
}

type Unsent = { partnerId: string; partIndex: number; status: string; reason?: string };
/** Deletes a broadcast's messages from Discord: all, some partners' or one part's. */
export async function unsend(cmd: Unsend, apiUrl: string): Promise<Answer> {
  const what = [
    cmd.part ? `part ${cmd.part}` : "every part",
    cmd.partners.length ? `from ${cmd.partners.join(", ")}` : "from every partner's server",
  ].join(" ");
  await ask(`This deletes ${what} of post ${cmd.id}. It cannot be undone.`, cmd.yes);
  const results = await api<Unsent[]>(
    apiUrl,
    "DELETE",
    `/broadcasts/posts/${encodeURIComponent(cmd.id)}`,
    {
      ...(cmd.partners.length && { partnerIds: cmd.partners }),
      ...(cmd.part && { partIndex: cmd.part - 1 }),
    },
  );
  if (!results.length)
    throw new UsageError(
      "Nothing was deleted: the post has no sent message that matches (check the partner keys and the part)",
    );
  const failed = results.filter((r) => r.status === "failed");
  return {
    data: results,
    lines: [
      `${results.filter((r) => r.status === "deleted").length} of ${results.length} messages deleted`,
      ...results
        .filter((r) => r.status !== "deleted")
        .map(
          (r) =>
            `${r.status.toUpperCase()}\tpart ${r.partIndex + 1}\t${r.partnerId}\t${r.reason ?? ""}`,
        ),
    ],
    code: failed.length ? 1 : 0,
  };
}
