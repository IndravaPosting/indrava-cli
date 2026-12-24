// indrava broadcast ...: one file that plans, previews, sends, edits and exports a partner broadcast.
// The work is the SDK's (@indrava/sdk: planBroadcast, sendBroadcast ...); this prints it.
import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import {
  applyBroadcast,
  type BroadcastCheck,
  type BroadcastHost,
  codeLines,
  diffLines,
  diffSent,
  editBroadcast,
  type editSummary,
  exportSentBroadcast,
  jumpLinks,
  listThemes,
  type Part,
  type PreparedBroadcast,
  type Problem,
  page,
  pingCheckLine,
  planBroadcast,
  planBroadcastOnly,
  previewBroadcast,
  replyBroadcast,
  type Shown,
  sendBroadcast,
  strictRoles,
} from "@indrava/sdk";
import { UsageError } from "#/args-error.ts";
import type { Broadcast } from "#/broadcast-args.ts";
import { type State, type Summary, stateLines, summaryLine } from "#/broadcast-edits.ts";
import { draw } from "#/discord-html.ts";
import { host } from "#/manifest.ts";
import { upload } from "#/prepared.ts";
import { shortId } from "#/request-helpers.ts";
import { api, sdk } from "#/session.ts";

export { groupFor } from "@indrava/sdk";

export type Answer = { data: unknown; lines: string[]; code?: number };
type Follow = (id: string) => Promise<{ data: unknown; lines: string[]; code: number }>;

export async function ask(question: string, yes: boolean): Promise<void> {
  if (yes) return;
  if (!process.stdin.isTTY)
    throw new UsageError(`${question}\nNo terminal to ask: add --yes to go ahead`);
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const answer = await rl.question(`${question} Go ahead? [y/N] `);
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) throw new UsageError("Stopped: nothing was sent");
}

/** The machine side of a broadcast: files, YAML and paths, and the upload (cached, resumable). */
export const broadcastHost = (apiUrl: string): BroadcastHost => ({
  ...host,
  isFile: (f) => existsSync(f) && statSync(f).isFile(),
  upload: (f) => upload(apiUrl, f, true),
});

const say = (p: Problem) =>
  `${(p.severity ?? "error") === "error" ? "ERROR" : (p.severity ?? "").toUpperCase()}\t${p.message}`;

export function planLines(r: PreparedBroadcast, c: BroadcastCheck): string[] {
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
    ...(Object.keys(r.m.themes ?? {}).length ? [`THEME\t${r.theme ?? "none"}`] : []),
    `${r.m.name} → ${r.group.name}${r.to.test ? " (test)" : ""}: ${picked.length} partner${picked.length === 1 ? "" : "s"}${picked.length ? ` (${picked.join(", ")})` : ""}`,
    ...r.m.parts.map(line),
    ...r.m.edits.map(
      (e) => `  edit ${e.id}\t${e.at ?? "when you run it"}\tpart ${r.m.parts[e.part]?.id}`,
    ),
    ...r.m.replies.map(
      (x) => `  reply ${x.id}\t${x.at ?? "when you run it"}\tto part ${r.m.parts[x.part]?.id}`,
    ),
    ...c.servers.flatMap((s) => s.skipped.map((x) => `SKIP\t${x.partnerKey}\t${x.reason}`)),
    ...c.pings.map(
      (x) =>
        `PING\t${x.part}\t${x.partner}\t${
          [
            ...x.roles.map(
              (r) => `${r.name}=${r.discordName ? `@${r.discordName} ` : ""}${r.id} ${r.status}`,
            ),
            ...(x.here ? ["here"] : []),
            ...(x.everyone ? ["everyone"] : []),
          ].join(", ") || "nobody"
        }`,
    ),
    ...pingCheckLine(c.pingCheck),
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

/** What an edit-all answered, as lines. */
const edited = (s: ReturnType<typeof editSummary>) => ({
  lines: [
    `${s.edited} of ${s.total} messages edited`,
    ...s.failed.map(
      (r) => `FAILED\tpart ${r.partIndex + 1}\t${shortId(r.partnerId)}\t${r.reason ?? ""}`,
    ),
  ],
  code: s.exitCode,
});

/** `send --open`: each message's jump link, the first opened with the system's opener. */
function openFirst(sends: Parameters<typeof jumpLinks>[0]) {
  const { first, links } = jumpLinks(sends);
  if (!first) return ["OPEN\tno message link is known yet (the Discord server is not learnt)"];
  const [cmd, ...args] =
    process.platform === "darwin"
      ? ["open", first]
      : process.platform === "win32"
        ? ["cmd", "/c", "start", "", first]
        : ["xdg-open", first];
  // an opener that is missing is not a failed send
  spawn(cmd as string, args, { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
  return links.map((x) => `OPEN\tpart ${x.part}\t${x.partner}\t${x.url}`);
}

export async function broadcast(cmd: Broadcast, apiUrl: string, follow: Follow): Promise<Answer> {
  const client = sdk(apiUrl);
  const io = broadcastHost(apiUrl);
  const confirm = (q: string) => ask(q, cmd.yes);
  const file = cmd.file as string;
  const run = {
    vars: cmd.vars,
    test: cmd.test,
    ...(cmd.at && { at: cmd.at }),
    ...(cmd.theme && { theme: cmd.theme }),
  };

  if (cmd.verb === "export") {
    const yaml = await exportSentBroadcast(client, io, cmd.post as string);
    return { data: { manifest: yaml }, lines: [yaml.trimEnd()] };
  }

  if (cmd.verb === "sends") {
    type Row = {
      partIndex: number;
      partnerName: string | null;
      serverKey?: string | null;
      status: string;
      pinged?: string[];
      pingedActual?: { roles: string[]; everyone: boolean } | null;
      pingMismatch?: string[];
    };
    type Later = {
      id?: string;
      postId?: string;
      status: string;
      summary: Summary;
      results: State[];
    };
    type Old = {
      partIndex: number;
      partnerId: string;
      serverKey: string | null;
      messageId: string;
      deletedAt: string | null;
    };
    // with the edits and replies: how each ended per server, and the older copies a resend left
    const all = (await client.broadcasts.sends.list({
      postId: cmd.post as string,
      limit: 500,
      include: "edits",
    } as never)) as unknown as {
      sends: Row[];
      edits: Later[];
      replies: Later[];
      superseded: Old[];
    };
    const rows = all.sends;
    const later = (word: string, list: Later[]) =>
      list.flatMap((x) => [
        `${word} ${shortId(x.id ?? x.postId)}\t${x.status}\t${summaryLine(x.summary)}`,
        ...stateLines(x.results),
      ]);
    return {
      data: all,
      lines: [
        ...later("edit", all.edits),
        ...later("reply", all.replies),
        ...all.superseded.map((x) =>
          [
            x.deletedAt ? "superseded (deleted)" : "superseded",
            `part ${x.partIndex + 1}`,
            x.serverKey ?? shortId(x.partnerId),
            `message ${x.messageId}`,
          ].join("\t"),
        ),
        ...rows.map((r) =>
          [
            r.partnerName ?? "",
            r.serverKey ?? "",
            `part ${r.partIndex + 1}`,
            r.status,
            `pinged ${r.pinged?.join(",") || "nobody"}`,
            r.pingedActual
              ? `Discord pinged ${[...r.pingedActual.roles, ...(r.pingedActual.everyone ? ["everyone/here"] : [])].join(",") || "nobody"}`
              : "",
            r.pingMismatch?.length ? `MISMATCH ${r.pingMismatch.join(",")}` : "",
          ].join("\t"),
        ),
      ],
    };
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

  if (cmd.verb === "themes") {
    const t = await listThemes(client, io, file, {
      vars: cmd.vars,
      year: cmd.at?.getUTCFullYear(),
    });
    return {
      data: t,
      lines: [
        `theme: ${t.choice} (${t.timezone}, ${t.year})`,
        ...t.themes.map(
          (x) =>
            `${x.name}\t${x.parts.join(", ") || "no parts"}\t${x.dates.join(" ") || "no day in the calendar"}`,
        ),
        ...(t.themes.length ? [] : ["The file has no themes"]),
      ],
    };
  }

  if (cmd.verb === "preview") {
    const p = await previewBroadcast(client, io, file, {
      ...run,
      partner: cmd.partner,
      mint: cmd.mint,
    });
    const written =
      cmd.out &&
      (() => {
        const width = cmd.mobile ? 390 : 620;
        return draw(page(p.who, p.parts as unknown as Shown[], width), cmd.out, width);
      })();
    return {
      data: {
        partner: p.partner,
        theme: p.theme,
        parts: p.parts,
        ...(written && { file: written }),
      },
      lines: [
        ...(p.theme ? [`THEME\t${p.theme}`] : []),
        ...(written ? [`Wrote ${written}`] : [JSON.stringify(p.parts, null, 2)]),
        ...p.missing.map((x) => `ERROR\t${x}`),
      ],
      ...(p.exitCode && { code: p.exitCode }),
    };
  }

  if (cmd.verb === "plan") {
    const planned = cmd.only.length
      ? await planBroadcastOnly(client, io, file, { ...run, only: cmd.only })
      : await planBroadcast(client, io, file, run);
    const p = cmd.strict ? strictRoles(planned) : planned;
    return {
      data: p.json,
      lines: planLines(p.prepared, p.check),
      ...(p.exitCode && { code: p.exitCode }),
    };
  }

  if (cmd.verb === "send") {
    const s = await sendBroadcast(client, io, file, {
      ...run,
      again: cmd.again,
      only: cmd.only,
      confirm,
      follow,
      progress: (message) => {
        if (!cmd.json) console.error(message);
      },
    });
    if (!s.sent)
      return {
        data: s.plan.json,
        lines: planLines(s.plan.prepared, s.plan.check),
        code: s.exitCode,
      };
    const links = cmd.open ? openFirst(s.sends) : [];
    return {
      data: { id: s.id, test: s.test, parts: s.parts, later: s.later, exitCode: s.followCode },
      lines: [
        s.id,
        ...s.parts.map((p) => `part ${p.part}\t${p.sent} sent\t${p.failed.length} failed`),
        ...s.parts.flatMap((p) =>
          p.failed.map((f) => `FAILED\tpart ${p.part}\t${f.partner}\t${f.error}`),
        ),
        // a test send pings nobody; the answer says whom it would have
        ...(s.test
          ? (s.sends as { partIndex: number; partnerName: string; wouldPing?: string[] }[]).flatMap(
              (x) =>
                x.wouldPing?.length
                  ? [
                      `would ping: ${x.wouldPing.join(", ")}\tpart ${s.parts[x.partIndex]?.part}\t${x.partnerName}`,
                    ]
                  : [],
            )
          : []),
        ...s.followLines,
        ...s.later,
        ...links,
        "The same file sent again returns this post; --again sends a new one",
      ],
      code: s.exitCode,
    };
  }

  // what is left works on a post that is out: a test post stays with the test group
  const postId = cmd.post as string;
  if (cmd.verb === "edit") {
    const e = await editBroadcast(client, io, file, postId, {
      vars: cmd.vars,
      pick: cmd.pick,
      confirm,
    });
    return { data: e.results, ...edited(e) };
  }
  if (cmd.verb === "reply") {
    const x = await replyBroadcast(client, io, file, postId, {
      vars: cmd.vars,
      pick: cmd.pick,
      again: cmd.again,
      confirm,
      follow,
    });
    return {
      data: { id: x.id, exitCode: x.exitCode },
      lines: [x.id, ...x.lines],
      code: x.exitCode,
    };
  }
  // diff | apply
  const shown = (d: Parameters<typeof diffLines>[0]) => {
    const lines = diffLines(d);
    return {
      data: { changes: d.changes, values: d.values, later: d.later, replaces: d.replaces },
      lines: lines.length ? lines : ["No changes"],
    };
  };
  if (cmd.verb === "diff")
    return shown(await diffSent(client, io, file, postId, { vars: cmd.vars }));
  const a = await applyBroadcast(client, io, file, postId, {
    vars: cmd.vars,
    confirm,
    dryRun: cmd.dryRun,
    allowReplace: cmd.allowReplace,
    // the plan is printed before anything is asked or changed, also with --yes
    show: (lines) => {
      if (!cmd.json && !cmd.dryRun) console.error(lines.join("\n"));
    },
  });
  if (!a.applied) return shown(a);
  const done = edited(a);
  return {
    data: { results: a.results, later: a.done },
    lines: [...done.lines, ...a.done.map((x) => `${x.kind} ${x.name ?? x.id}\t${x.action}: done`)],
    code: done.code,
  };
}
