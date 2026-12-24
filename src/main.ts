#!/usr/bin/env node
import "#/temporal.ts";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type Channel,
  cadence,
  channelLabel,
  dryRunLine,
  finalSummary,
  IndravaError,
  InputError,
  type Resolved,
  readBodies,
  resolveAt,
  showAt,
  type When,
} from "@indrava/sdk";
import { parse, saveBody, UsageError } from "#/args.ts";
import { COMMANDS } from "#/args-tables.ts";
import type { Command, Wait } from "#/args-types.ts";
import { broadcast } from "#/broadcast.ts";
import { edits } from "#/broadcast-edits.ts";
import { stages } from "#/broadcast-stages.ts";
import { campaign } from "#/campaign.ts";
import { channelSets, listCell, ownLines, withSets } from "#/channel-sets.ts";
import {
  channelsConnect,
  leftOut,
  patchDiff,
  previewTable,
  type Skipped,
} from "#/channels-connect.ts";
import { codesTool } from "#/codes.ts";
import { codesPrograms } from "#/codes-programs.ts";
import { doctor, setupLinks } from "#/doctor.ts";
import { helpFor } from "#/help.ts";
import { prepareCsv } from "#/import.ts";
import { aligned, alignsWith, batchCosts, type Cost, costLines, costPost } from "#/import-align.ts";
import { testOnly } from "#/keys.ts";
import { buildRequest } from "#/operations.ts";
import { partnerRoles } from "#/partner-roles.ts";
import { postsCaption } from "#/posts-caption.ts";
import { postsChannels } from "#/posts-channels.ts";
import { confirmTargets, prepared, resolvedLines, upload } from "#/prepared.ts";
import { clientId, dryRun, readData, rows, SHORT_ID_LISTS, shortId } from "#/request-helpers.ts";
import { ApiError, api, credentials, dir, load, login, sdk } from "#/session.ts";
import { resend, unsend } from "#/unsend.ts";
import { USAGE } from "#/usage.ts";
import { latestVersion, newer, VERSION } from "#/version.ts";
import { issueLines, listTable, scheduledLines } from "#/wait.ts";

type Post = {
  id: string;
  status: string;
  scheduledAt: string | null;
  parts: { text: string }[];
  targets?: unknown[];
};

/** The workspace's timezone (whoami), asked once per run. */
let zone: Promise<string> | undefined;
const workspaceZone = (apiUrl: string) =>
  (zone ??= api<{ timezone?: string }>(apiUrl, "GET", "/me").then((m) => m.timezone || "UTC"));

/** --at in local time as UTC ISO: --timezone, else the workspace's zone. */
async function atFor(apiUrl: string, w: When) {
  try {
    return resolveAt(w, w.zone ?? (await workspaceZone(apiUrl)));
  } catch (e) {
    if (e instanceof IndravaError) throw e;
    throw new UsageError((e as Error).message);
  }
}

/** "Scheduled: 2026-12-12 20:00 EST (2026-12-13 01:00Z)", or nothing without a time. */
async function scheduledLine(apiUrl: string, at: unknown) {
  if (typeof at !== "string" || !at) return [];
  const z = await workspaceZone(apiUrl).catch(() => "UTC");
  return [`Scheduled: ${showAt(at, z)}`];
}

/** --wait / posts watch: a line per status change, then the outcome and its exit code. */
async function follow(
  apiUrl: string,
  id: string,
  until: "settled" | "accepted",
  wait: Wait,
  asJson: boolean,
) {
  const outcome = await sdk(apiUrl).watchPost(
    id,
    { until, ...wait },
    // with --json, stdout is the one final object; each change goes to stderr as NDJSON
    (c) =>
      asJson
        ? console.error(JSON.stringify(c))
        : console.log(
            [
              c.channelId ?? `post ${c.postId}`,
              c.partsTotal ? `${c.status} (${c.partsSent} of ${c.partsTotal} parts)` : c.status,
              c.error ?? c.remoteUrl ?? c.reason ?? "",
            ]
              .join("\t")
              .trimEnd(),
          ),
  );
  const links = await api<Parameters<typeof finalSummary>[1]>(
    apiUrl,
    "GET",
    `/links?postId=${encodeURIComponent(id)}`,
  ).catch(() => []);
  const targets = finalSummary(outcome.post, links);
  // the caption TikTok's inbox does not carry: printed to paste in the app
  const captions = targets.flatMap((t) =>
    t.inboxCaption ? [`TikTok inbox caption (${t.channelId}):`, t.inboxCaption, ""] : [],
  );
  const when =
    outcome.post.status === "scheduled"
      ? scheduledLines(outcome.post, await workspaceZone(apiUrl).catch(() => "UTC"))
      : [];
  return {
    data: {
      id,
      exitCode: outcome.code,
      targets,
      ...(outcome.note && { note: outcome.note }),
      ...(outcome.code === 2 && {
        timedOut: true,
        summary: outcome.summary,
        waiting: outcome.waiting,
      }),
      post: outcome.post,
    },
    // the summary line last
    lines: [...captions, ...(outcome.note ? [outcome.note] : []), ...when],
    code: outcome.code,
  };
}

type ImportCmd = Extract<Command, { name: "posts import" }>;
type Problem = { message: string; severity?: string };

/** posts import: a CSV through POST /posts/import, JSON or NDJSON bodies one by one through POST /posts. */
async function importPosts(cmd: ImportCmd, apiUrl: string) {
  const text = readFileSync(cmd.file, "utf8");
  const zone = cmd.timezone ?? (cmd.every ? await workspaceZone(apiUrl) : "UTC");
  const plan = cmd.every ? { every: cmd.every, at: cmd.at, start: cmd.start, zone } : undefined;
  const bodies = readBodies(text);
  if (!bodies) {
    if (plan && cmd.format && cmd.format !== "YYYY-MM-DD HH:mm")
      throw new UsageError("--every writes dates as YYYY-MM-DD HH:mm: leave --format out");
    const data = await api<{
      rows: {
        line: number;
        at: string | null;
        channelIds?: string[];
        errors: Problem[];
        warnings: Problem[];
      }[];
      costs?: Cost[];
    }>(apiUrl, "POST", "/posts/import", {
      csv: await prepareCsv(text, (f) => upload(apiUrl, f, true), plan),
      ...(cmd.mode && { mode: cmd.mode }),
      ...(cmd.format && { format: cmd.format }),
      ...(cmd.timezone && { timezone: cmd.timezone }),
      ...(cmd.dryRun && { dryRun: true }),
      ...(cmd.batchKey && { batchKey: cmd.batchKey }),
      ...(cmd.allowDuplicate && { allowDuplicate: true }),
    });
    if (!cmd.dryRun) return { data, lines: [JSON.stringify(data, null, 2)] };
    const names = new Map(
      (await api<Channel[]>(apiUrl, "GET", "/channels")).map((c) => [c.id, channelLabel(c)]),
    );
    return {
      data,
      lines: [
        ...data.rows.map((r) =>
          dryRunLine(
            `line ${r.line}`,
            r.at,
            zone,
            (r.channelIds ?? []).map((id) => names.get(id) ?? id),
            [...r.errors, ...r.warnings].map((p) => p.message),
          ),
        ),
        ...costLines(
          data.costs,
          (n) => `line ${n}`,
          (id) => names.get(id) ?? id,
        ),
      ],
    };
  }
  // a post lined up with one that exists takes that post's time, not the cadence's
  const open = bodies.filter((b) => !b.scheduledAt && !alignsWith(b));
  const costed: ReturnType<typeof costPost>[] = [];
  const times = plan ? cadence(plan, open.length) : [];
  const results: Record<string, unknown>[] = [];
  const lines: string[] = [];
  for (const [i, raw] of bodies.entries()) {
    const n = i + 1;
    let at = (raw.scheduledAt as string | undefined) ?? times[open.indexOf(raw)];
    try {
      const resolved: Resolved = new Map();
      const row = await aligned(apiUrl, raw);
      at = (row.scheduledAt as string | undefined) ?? at;
      const body = await prepared(
        apiUrl,
        { ...row, ...(at && { scheduledAt: at }) },
        false,
        resolved,
      );
      if (cmd.dryRun) {
        const { action: _, scheduledAt: __, idempotencyKey: ___, ...check } = body;
        const v = await api<{
          problems: Problem[];
          channels: { provider: string; name: string }[];
          skipped?: { channel: string; code: string }[];
        }>(apiUrl, "POST", "/posts/validate", { ...check, preview: true });
        results.push({ post: n, scheduledAt: at ?? null, ...v });
        costed.push(costPost(body));
        lines.push(
          dryRunLine(
            `#${n}`,
            at && new Date(at).toISOString(),
            zone,
            v.channels.map(channelLabel),
            [
              ...v.problems.filter((p) => p.severity !== "info").map((p) => p.message),
              ...(v.skipped ?? []).map((k) => `left out ${k.channel} (${k.code})`),
            ],
          ),
        );
        continue;
      }
      const action =
        body.action ?? (cmd.mode === "draft" || cmd.mode === "queue" ? "draft" : "schedule");
      if (action !== "draft" && !cmd.yes) await confirmTargets(apiUrl, body, resolved);
      const saved = await api<{ id: string; status?: string }>(apiUrl, "POST", "/posts", {
        ...body,
        action,
        ...(cmd.batchKey && !body.idempotencyKey && { idempotencyKey: `${cmd.batchKey}:${n}` }),
        ...(cmd.allowDuplicate && { allowDuplicate: true }),
      });
      if (cmd.mode === "queue" && !raw.action)
        // a set's channels that cannot publish come off the draft instead of failing the row
        await api(apiUrl, "POST", `/posts/${encodeURIComponent(saved.id)}/enqueue`, {
          ...(body.skipBlocked === true && { skipBlocked: true }),
        });
      results.push({ post: n, id: saved.id, status: saved.status, scheduledAt: at ?? null });
      lines.push(
        [
          `#${n}`,
          saved.id,
          cmd.mode === "queue" ? "queued" : (saved.status ?? action),
          at ?? "-",
        ].join("\t"),
      );
    } catch (e) {
      // one bad post does not stop the others; the exit code says some failed
      results.push({ post: n, status: "failed", error: (e as Error).message });
      lines.push([`#${n}`, "-", "failed", (e as Error).message].join("\t"));
    }
  }
  if (costed.length) {
    // what the batch needs in X credits and YouTube quota, and the posts left out (by place in the file)
    const said = await batchCosts(
      () => api<{ costs: Cost[] }>(apiUrl, "POST", "/posts/costs", { posts: costed }),
      (i) => `#${i}`,
    );
    lines.push(...said.lines);
    if (said.costs.length) results.push({ costs: said.costs });
  }
  return { data: results, lines, ...(results.some((r) => r.status === "failed") && { code: 1 }) };
}

/** Runs a command; returns the data (for --json) and the lines a person reads. */
async function run(
  cmd: Command,
  apiUrl: string,
): Promise<{ data: unknown; lines: string[]; code?: number }> {
  switch (cmd.name) {
    case "help": {
      const usage = (cmd.topic && helpFor(cmd.topic)) || USAGE;
      return { data: { usage }, lines: [usage] };
    }
    case "login": {
      const data = await login(cmd, apiUrl);
      return { data, lines: [`Signed in to ${apiUrl}`] };
    }
    case "version": {
      const latest = await latestVersion({
        read: () => {
          try {
            return JSON.parse(readFileSync(join(dir, "latest.json"), "utf8"));
          } catch {
            return undefined;
          }
        },
        write: (v) => {
          try {
            mkdirSync(dir, { recursive: true });
            writeFileSync(join(dir, "latest.json"), JSON.stringify(v));
          } catch {} // no cache: asked again next time
        },
      });
      const update = latest && newer(latest, VERSION) ? latest : null;
      return {
        data: { version: VERSION, latest: latest ?? null, updateAvailable: !!update },
        lines: [
          VERSION,
          ...(update ? [`${update} is out: npm install -g @indrava/cli@${update}`] : []),
        ],
      };
    }
    case "doctor":
      return doctor(apiUrl, cmd.apiUrl);
    case "setup links":
      return setupLinks(cmd, apiUrl);
    case "logout":
      credentials.clear();
      return { data: { ok: true }, lines: ["Signed out"] };
    case "commands": {
      const width = Math.max(...COMMANDS.map((c) => c.command.length));
      return {
        data: COMMANDS,
        lines: COMMANDS.map((c) => `${c.command.padEnd(width)}  ${c.summary}`),
      };
    }
    case "call": {
      // flags win over --data: the file is the base, the command line the change
      let input = { ...(cmd.data === undefined ? {} : readData(cmd.data)), ...cmd.input };
      // posts patch with a filter: --data is the patch, the flags the filter
      if (cmd.id === "posts.patchMany" && !input.patch) {
        const { status, campaign, ids, dryRun, ...patch } = input;
        input = {
          patch,
          ...(status !== undefined && { status: [status].flat() }),
          ...(campaign !== undefined && { campaign }),
          ...(ids !== undefined && { ids: [ids].flat() }),
          ...(dryRun !== undefined && { dryRun }),
        };
      }
      if (cmd.clientName) input.clientId = await clientId(apiUrl, cmd.clientName);
      if (cmd.id === "developers.keys.create" && input.testOnly)
        input = await testOnly(apiUrl, input);
      if (cmd.when) input.scheduledAt = await atFor(apiUrl, cmd.when);
      if (cmd.id === "posts.save" || cmd.id === "posts.validate") {
        const resolved: Resolved = new Map();
        input = await prepared(apiUrl, input, cmd.dryRun, resolved);
        const sends = ["now", "schedule"].includes(String(input.action)) && !input.dryRun;
        if (cmd.id === "posts.save" && sends && !cmd.dryRun && !cmd.yes)
          await confirmTargets(apiUrl, input, resolved);
      }
      if (cmd.mergeDefaults) {
        const current = await api<{ defaults?: object }>(
          apiUrl,
          "GET",
          `/channels/${encodeURIComponent(String(input.id))}`,
        );
        input.defaults = { ...current.defaults, ...(input.defaults as object) };
      }
      let request: ReturnType<typeof buildRequest>;
      try {
        request = buildRequest(cmd.id, input);
      } catch (e) {
        throw new UsageError((e as Error).message);
      }
      if (cmd.dryRun && request.method !== "GET") return dryRun(apiUrl, request);
      const data = await api<unknown>(apiUrl, request.method, request.path, request.body);
      const saved = data as { id?: string; dryRun?: boolean } | undefined;
      if (cmd.wait && !saved?.dryRun) {
        const id = cmd.id === "posts.retry" ? String(input.id) : saved?.id;
        if (id) {
          // a post saved to go out now is followed until it is out; any other until accepted
          const until = cmd.id === "posts.save" && input.action !== "now" ? "accepted" : "settled";
          if (cmd.id === "posts.save" && !cmd.json) console.log(id);
          return follow(apiUrl, id, until, cmd.wait, cmd.json);
        }
      }
      // the snippets as they are, ready to paste
      if (cmd.id === "links.domainSetup") {
        const setup = data as { steps: { title: string; file?: string; snippet: string }[] };
        const lines = setup.steps.flatMap((s) => [
          `# ${s.title}${s.file ? ` (${s.file})` : ""}`,
          s.snippet,
          "",
        ]);
        if (!cmd.write) return { data, lines };
        // one step is a file as it is (middleware.js, nginx.conf); several keep their headings
        const only = setup.steps.length === 1 ? setup.steps[0] : undefined;
        writeFileSync(cmd.write, only ? `${only.snippet}\n` : lines.join("\n"));
        return { data, lines: [`Wrote ${cmd.write}`] };
      }
      if ((cmd.id === "posts.patch" || cmd.id === "posts.patchMany") && input.dryRun)
        return { data, lines: patchDiff(data) };
      if (cmd.id === "channels.list") {
        if (!cmd.fields || cmd.fields.some((f) => f === "sets" || f === "template"))
          await withSets(apiUrl, data as Record<string, unknown>[]);
        // a header and the columns a person reads; --fields picks them, also for --json
        const fields = cmd.fields ?? [
          "id",
          "provider",
          "handle",
          "name",
          "status",
          "clientId",
          "sets",
          "template",
        ];
        const list = (data as Record<string, unknown>[]).map((c) =>
          Object.fromEntries(fields.map((f) => [f, c[f] ?? null])),
        );
        return {
          data: cmd.fields ? list : data,
          lines: [
            fields.map((f) => (f === "clientId" ? "client" : f)),
            ...list.map((c) => fields.map((f) => listCell(f === "id" ? shortId(c[f]) : c[f]))),
          ].map((r) => r.join("\t")),
        };
      }
      return {
        data: data ?? { ok: true },
        lines:
          ownLines(cmd.id, data) ??
          rows(data, request.method === "GET" && SHORT_ID_LISTS.test(request.path)),
      };
    }
    case "media upload": {
      const id = await upload(apiUrl, cmd.file, cmd.cache);
      return { data: { id }, lines: [id] };
    }
    case "posts import":
      return importPosts(cmd, apiUrl);
    case "analytics overview": {
      const query = new URLSearchParams({ from: cmd.from, to: cmd.to });
      const data = await api<Record<string, unknown>>(
        apiUrl,
        "GET",
        `/analytics/overview?${query}`,
      );
      return { data, lines: [JSON.stringify(data, null, 2)] };
    }
    case "posts list": {
      const query = new URLSearchParams(cmd.status.map((s) => ["status[]", s]));
      if (cmd.limit) query.set("limit", String(cmd.limit));
      const data = await api<Post[]>(apiUrl, "GET", `/posts?${query}`);
      if (cmd.table) {
        const z = await workspaceZone(apiUrl).catch(() => "UTC");
        return {
          data,
          lines: listTable(
            data.map((p) => ({ ...p, id: String(shortId(p.id)) })),
            z,
          ),
        };
      }
      return {
        data,
        lines: data.map((p) =>
          [
            shortId(p.id),
            p.status,
            p.scheduledAt ?? "-",
            (p.parts[0]?.text ?? "").slice(0, 60),
          ].join("\t"),
        ),
      };
    }
    case "connect": {
      const body = {
        provider: cmd.provider,
        maxUses: 1,
        ...(cmd.clientName && { clientId: await clientId(apiUrl, cmd.clientName) }),
        ...(cmd.expiresIn && { expiresIn: cmd.expiresIn }),
      };
      if (cmd.dryRun)
        return dryRun(apiUrl, {
          method: "POST",
          path: "/channels/invites",
          body: JSON.stringify(body),
        });
      const invite = await api<{ id: string; url: string }>(
        apiUrl,
        "POST",
        "/channels/invites",
        body,
      );
      console.error(
        `Send this link to the account's owner:\n${invite.url}\nWaiting until it is used (Ctrl-C stops waiting; the link keeps working)...`,
      );
      for (;;) {
        await new Promise((r) => setTimeout(r, 3000));
        const state = await api<{ status: string; channelIds: string[] }>(
          apiUrl,
          "GET",
          `/channels/invites/${invite.id}`,
        );
        if (state.status === "pending" && !state.channelIds.length) continue;
        if (!state.channelIds.length) throw new ApiError(410, `The link ${state.status} unused`);
        return { data: { ...state, url: invite.url }, lines: state.channelIds };
      }
    }
    case "posts save": {
      if (cmd.when) cmd = { ...cmd, at: await atFor(apiUrl, cmd.when) };
      const resolved: Resolved = new Map();
      const body = await prepared(apiUrl, saveBody(cmd, readData), cmd.dryRun, resolved);
      if (cmd.textOnly) body.ignore = ["media"];
      if (cmd.skipBlocked) body.skipBlocked = true;
      const said = resolvedLines(resolved);
      if (cmd.printBody) console.error(JSON.stringify(body, null, 2));
      if (cmd.preview) {
        const [data, channels] = await Promise.all([
          api<Parameters<typeof previewTable>[0]>(apiUrl, "POST", "/posts", {
            ...body,
            dryRun: true,
          }),
          api<Channel[]>(apiUrl, "GET", "/channels"),
        ]);
        const { table, lines } = previewTable(data, channels);
        return {
          data: { ...data, table, resolved: Object.fromEntries(resolved) },
          lines: [
            ...said,
            ...(await scheduledLine(apiUrl, body.scheduledAt)),
            ...lines,
            ...leftOut(data),
          ],
        };
      }
      if (cmd.dryRun)
        return dryRun(apiUrl, { method: "POST", path: "/posts", body: JSON.stringify(body) });
      if (cmd.action !== "draft" && !cmd.yes) await confirmTargets(apiUrl, body, resolved);
      const data = await api<{ id: string }>(
        apiUrl,
        "POST",
        "/posts",
        body,
        cmd.idempotencyKey ? { "idempotency-key": cmd.idempotencyKey } : {},
      );
      // stderr: stdout stays the id alone for scripts
      if (!cmd.json) for (const line of leftOut(data)) console.error(line);
      if (cmd.action === "draft" && !cmd.json)
        console.error("Saved as a draft (nothing will publish)");
      if (!cmd.wait) return { data, lines: [data.id] };
      if (!cmd.json) console.log(data.id);
      if (!cmd.json) for (const line of said) console.error(line);
      // schedule and create wait until the post is accepted, not until its time comes
      const followed = await follow(
        apiUrl,
        data.id,
        cmd.action === "now" ? "settled" : "accepted",
        cmd.wait,
        cmd.json,
      );
      // the channels left out are no targets of the post: --wait --json names them still
      const { skipped } = data as Skipped;
      return skipped?.length ? { ...followed, data: { ...followed.data, skipped } } : followed;
    }
    case "channels connect":
      return channelsConnect(cmd, apiUrl);
    case "channel-sets":
      return channelSets(cmd, apiUrl);
    case "broadcast": {
      const { wait, json } = cmd;
      return broadcast(cmd, apiUrl, (id) => follow(apiUrl, id, "settled", wait, json));
    }
    case "codes tool":
      return codesTool(cmd, apiUrl);
    case "codes programs":
      return codesPrograms(cmd, apiUrl);
    case "campaign":
      return campaign(cmd, apiUrl);
    case "partners roles":
      return partnerRoles(cmd, apiUrl);
    case "posts caption":
      return postsCaption(cmd, apiUrl);
    case "posts unsend":
      return unsend(cmd, apiUrl);
    case "broadcast edits":
      return edits(cmd, apiUrl);
    case "broadcast stages":
      return stages(cmd, apiUrl);
    case "posts resend":
      return resend(cmd, apiUrl);
    case "posts channels":
      return postsChannels(cmd, apiUrl);
    case "posts watch":
      return follow(apiUrl, cmd.id, "settled", cmd.wait, cmd.json);
  }
}

const wantsJson = process.argv.includes("--json");
// --api-url, then $INDRAVA_API_URL, then the API logged in to, then the hosted API
// a base given with /api/v1 (the form used up to 0.2.2) is the same API: the CLI adds it itself
const apiUrlFor = (flag = argValue("--api-url")) =>
  (flag ?? process.env.INDRAVA_API_URL ?? load()?.apiUrl ?? "https://api.indrava.net")
    .replace(/\/+$/, "")
    .replace(/\/api\/v1$/, "");
function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
}
try {
  const cmd = parse(process.argv.slice(2));
  const apiUrl = apiUrlFor(cmd.apiUrl);
  const { data, lines, code } = await run(cmd, apiUrl);
  if (cmd.json || lines.length) console.log(cmd.json ? JSON.stringify(data) : lines.join("\n"));
  if (code) process.exitCode = code;
} catch (e) {
  const usage = e instanceof UsageError || e instanceof InputError;
  const status = e instanceof IndravaError ? e.status : undefined;
  // a network failure says where it tried to go: "fetch failed" alone hides a wrong --api-url
  const cause = e instanceof TypeError && (e.cause as { code?: string } | undefined)?.code;
  const failed = e instanceof IndravaError ? e : undefined;
  const required =
    status === 403 ? (failed?.data as { required?: string } | undefined)?.required : undefined;
  const message =
    (e instanceof TypeError && e.message === "fetch failed"
      ? `fetch failed: ${apiUrlFor()}${cause ? ` (${cause})` : ""}`
      : e instanceof Error
        ? e.message
        : String(e)) + (required ? `, or run \`indrava keys request-scope ${required}\`` : "");
  const details = issueLines(failed?.data);
  const data = failed?.data as { issues?: unknown } | undefined;
  console.error(
    wantsJson
      ? JSON.stringify({
          error: message,
          status,
          ...(failed?.url && { url: failed.url }),
          ...(data?.issues !== undefined && { issues: data.issues }),
          ...(data !== undefined && { data }),
        })
      : [`indrava: ${message}`, ...details.map((d) => `  ${d}`)].join("\n"),
  );
  if (usage && !wantsJson) console.error("\nRun `indrava help` for usage.");
  if (!usage && !wantsJson) console.error(`indrava ${VERSION} · ${apiUrlFor()}`);
  // plan: 1 is "could not plan" (sign-in, scope, network), 2 "problems found"
  const planning = process.argv[2] === "broadcast" && process.argv[3] === "plan";
  process.exitCode = usage ? 2 : status === 401 && !planning ? 3 : 1;
}
