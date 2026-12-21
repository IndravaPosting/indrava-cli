// indrava campaign: thin; the work is in the API (campaigns.*), reached through the SDK client.

import { writeFileSync } from "node:fs";
import { UsageError } from "#/args-error.ts";
import { planLines } from "#/broadcast.ts";
import { calendar } from "#/calendar.ts";
import { type CampaignCmd, list, type Result, show, when, zoneOf } from "#/campaign-args.ts";
import { create, fileOf, isExport, minutes, serverKeys } from "#/campaign-create.ts";
import { diffLines, edit, versionLine } from "#/campaign-edit.ts";
import { interactive } from "#/campaign-interactive.ts";
import { loadPresets, presetOf, writePresets } from "#/campaign-presets.ts";
import { complete, completion } from "#/complete.ts";
import { notify } from "#/notify.ts";
import { servers } from "#/servers.ts";
import { sdk } from "#/session.ts";

type Row = {
  name?: string;
  server?: string;
  serverKey?: string;
  state?: string;
  pings?: unknown;
  code?: string;
  messageUrl?: string;
  codeState?: string;
  lastError?: string;
  until?: string;
  reason?: string;
  onRelease?: string;
  action?: string;
  dueAt?: string;
};
export type Status = {
  name?: string;
  test?: boolean;
  state: string;
  timezone?: string;
  next?: { at?: string; kind?: string; detail?: { message?: string } };
  servers?: Row[];
  holds?: Row[];
  confirmations?: Row[];
};

const pingOf = (p: unknown): string => {
  if (p == null) return "";
  if (typeof p !== "object") return String(p);
  const o = p as Record<string, unknown>;
  const id = o.roleId ?? o.id;
  if (id != null) return `${o.name ?? o.role ?? "role"}=${id}`;
  // the API's { pinged, pingedActual, pingMismatch }: what Discord really pinged wins
  const [a, b, w] = [o.pingedActual, o.pinged, o.wouldPing].map((x) => (Array.isArray(x) ? x : []));
  const did = (a?.length ? a : (b ?? [])).map(pingOf).filter(Boolean).join(",");
  // a test send with pings off pinged nobody: say who the live one pings
  return did || (w?.length ? `would ping ${w.map(pingOf).join(",")}` : "");
};

/** `campaign status` on one screen. */
export function renderStatus(s: Status, tz = s.timezone ?? "UTC"): string[] {
  const out = [`${s.test ? "TEST " : ""}${s.name ?? "campaign"}  ${s.state}`];
  out.push(
    s.next
      ? `next: ${s.next.detail?.message ?? s.next.kind ?? "-"}${s.next.at ? ` at ${show(s.next.at, tz)}` : ""}`
      : "next: nothing planned",
  );
  const rows = s.servers ?? [];
  if (rows.length) {
    out.push("", ["SERVER", "STATE", "PINGS", "CODE", "MESSAGE", "LAST ERROR"].join("\t"));
    for (const r of rows)
      out.push(
        [
          [r.serverKey ?? r.server, r.name].filter(Boolean).join(" ") || "?",
          r.state ?? "",
          [r.pings ?? []].flat().map(pingOf).filter(Boolean).join(",") || "nobody",
          r.code ? `${r.code}${r.codeState ? ` (${r.codeState})` : ""}` : "-",
          r.messageUrl ?? "-",
          r.lastError ?? "",
        ].join("\t"),
      );
  }
  for (const h of s.holds ?? [])
    out.push(
      `HELD ${h.name ?? h.serverKey ?? h.server}: until ${show(h.until, tz)}${h.onRelease ? ` then ${h.onRelease}` : ""}${h.reason ? ` (${h.reason})` : ""}`,
    );
  for (const c of s.confirmations ?? [])
    out.push(`CONFIRM ${c.action ?? ""}: due ${show(c.dueAt, tz)}`);
  return out;
}

type DryRun = {
  name?: string;
  approval?: string | null;
  startsAt?: string;
  endsAt?: string | null;
  ends?: string;
  theme?: string;
  holds?: { server?: string; until?: string; reason?: string; onRelease?: string }[];
  confirmAt?: string | null;
  lateWaves?: { server: string; at?: string; confirmAt?: string | null }[];
  test?: boolean;
  preview?: unknown;
};

type Wave = NonNullable<DryRun["lateWaves"]>[number];
/** Late waves at the same time (and confirmation) are one wave. */
const waves = (ws: Wave[]) => {
  const by = new Map<string, Wave & { servers: string }>();
  for (const w of ws) {
    const k = `${w.at}|${w.confirmAt}`;
    const had = by.get(k);
    by.set(k, { ...w, servers: had ? `${had.servers}, ${w.server}` : w.server });
  }
  return [...by.values()];
};

/** A dry run reads like the plan: the file's plan (as `broadcast plan`), then what the campaign does. */
export function dryRunLines(
  m: DryRun,
  zone: string,
  planned: string[] = [],
  names: Record<string, string> = {},
): string[] {
  const at = (v: unknown) => (v ? show(String(v), zone) : "-");
  const ends =
    m.ends === "none" || m.endsAt === null
      ? "ends: none"
      : `ends ${at(m.endsAt)}${m.ends === "default 3d" ? " (default 3d)" : ""}`;
  return [
    `DRY RUN: nothing saved (times in ${zone})`,
    ...(m.test
      ? ["TEST campaign: runs for real on the file's test group, never a live partner"]
      : []),
    ...planned,
    ...(m.approval ? [`APPROVAL each send waits for ${String(m.approval)}`] : []),
    `CAMPAIGN ${String(m.name)} starts ${at(m.startsAt)}, ${ends}`,
    `THEME ${String(m.theme ?? "auto")}`,
    ...(m.holds ?? []).map(
      (h) =>
        `HOLD ${names[h.server ?? ""] ?? h.server} until ${at(h.until)}${h.reason ? ` (${h.reason})` : ""}, then ${h.onRelease ?? "send"}`,
    ),
    m.confirmAt ? `CONFIRM start asked at ${at(m.confirmAt)}` : "CONFIRM start: not asked",
    ...waves(m.lateWaves ?? []).map((w) =>
      w.confirmAt
        ? `CONFIRM late wave (${w.servers}) asked at ${at(w.confirmAt)}`
        : `LATE WAVE (${w.servers}) at ${at(w.at)}`,
    ),
    ...(m.preview ? [JSON.stringify(m.preview, null, 2)] : []),
  ];
}

const json = (data: unknown): Result => ({ data, lines: [JSON.stringify(data, null, 2)] });

function preset(c: CampaignCmd): Result {
  const [sub, name = ""] = c.args;
  const f = loadPresets();
  if (sub === "list")
    return {
      data: f,
      lines: [
        ...Object.entries(f.presets).map(([n, p]) => `${n}\t${JSON.stringify(p)}`),
        ...Object.entries(f.aliases).map(([n, a]) => `${n}\t${JSON.stringify(a)}`),
      ],
    };
  if (sub === "rm") {
    if (!f.presets[name]) throw new UsageError(`No preset "${name}"`);
    delete f.presets[name];
  } else {
    f.presets[name] = presetOf(c.o);
  }
  if (!c.dryRun) writePresets(f);
  return json({ name, ...(sub === "save" && { preset: f.presets[name] }), saved: !c.dryRun });
}

export async function campaign(c: CampaignCmd, apiUrl: string): Promise<Result> {
  if (c.group === "completion") return completion(c);
  if (c.group === "complete") return complete(c, apiUrl);
  const api = sdk(apiUrl);
  if (c.group === "servers") return servers(c, api);
  if (c.group === "notify") return notify(c, api);
  if (c.group === "calendar") return calendar(c, api);
  if (c.verb === "preset") return preset(c);
  const o = c.o;
  const [id = "", ...rest] = c.args;
  const tz = o.tz;
  const dryRun = c.dryRun || undefined;
  const w = dryRun && { dryRun };
  const keys = () => serverKeys(api, rest);
  const k = api.campaign;
  switch (c.verb) {
    case "create": {
      if (o.interactive) return interactive(c, api, apiUrl);
      const { made, tz: zone, plan, names } = await create(c, api, apiUrl);
      const m = made as Record<string, unknown>;
      if (m.dryRun !== true)
        return { data: made, lines: [`times in ${zone}`, JSON.stringify(made, null, 2)] };
      return {
        data: plan ? { ...m, plan: plan.json } : made,
        lines: dryRunLines(m as DryRun, zone, plan && planLines(plan.prepared, plan.check), names),
        ...(plan?.exitCode && { code: plan.exitCode }),
      };
    }
    case "list": {
      const rows = await k.list({});
      return {
        data: rows,
        lines: rows.map((r) =>
          [r.name, r.state, show(r.sendAt, (r.timezone as string | undefined) ?? zoneOf(tz))].join(
            "\t",
          ),
        ),
      };
    }
    case "status": {
      const s = (await k.status(id)) as Status;
      return { data: s, lines: renderStatus(s, tz) };
    }
    case "timeline":
      return json(await k.timeline(id));
    case "logs":
      return json(await k.logs(id));
    case "export": {
      const out = json(await k.export(id));
      if (!o.output) return out;
      writeFileSync(o.output, `${out.lines[0]}\n`);
      return { data: out.data, lines: [`wrote ${o.output}`] };
    }
    case "edit": {
      const { r, lines } = await edit(c, api, apiUrl);
      // a dry run also shows the whole plan after the change
      const plan = r.plan ? dryRunLines(r.plan as DryRun, zoneOf(tz ?? r.campaign?.timezone)) : [];
      return { data: r, lines: [...lines, ...diffLines(r), ...plan] };
    }
    case "versions": {
      const vs = await k.versions(id);
      return { data: vs, lines: vs.map((v) => versionLine(v, zoneOf(tz))) };
    }
    case "restore": {
      const v = Number(rest[0]);
      if (!Number.isInteger(v)) throw new UsageError("restore takes a version number");
      const r = await k.restore(id, v, { ...w });
      return { data: r, lines: diffLines(r) };
    }
    case "unhold": {
      const r = await k.unhold(id, await keys(), { ...w });
      return { data: r, lines: diffLines(r) };
    }
    case "promote":
      return json(await k.promote(id, { ...w, name: o.name, tz, at: when(o.at, tz) as string }));
    case "diff":
      // an exported campaign.json: what `edit -f` would change, as an edit dry run
      if (isExport(fileOf(o.file as string)))
        return campaign({ ...c, verb: "edit", dryRun: true }, apiUrl);
      return json(await k.diff(id, fileOf(o.file as string)));
    case "move":
      return json(
        await k.move(id, when(o.at, tz) as string, {
          ...w,
          onlyStart: o["only-start"] || undefined,
        }),
      );
    case "pause":
      return json(await k.pause(id, { ...w }));
    case "resume":
      return json(await k.resume(id, { ...w }));
    case "cancel":
      return json(await k.cancel(id, { ...w, deleteMessages: o["delete-messages"] || undefined }));
    case "update":
      return json(
        await k.update(id, { ...w, file: fileOf(o.file as string), force: o.force || undefined }),
      );
    case "hold":
      return json(
        await k.hold(id, await keys(), {
          ...w,
          until: when(o.until, tz),
          reason: o.reason,
          onRelease: o["on-release"] as never,
        }),
      );
    case "release":
      return json(await k.release(id, await keys(), { ...w, now: o.now || undefined }));
    case "add":
      return json(await k.add(id, await keys(), { ...w }));
    case "remove":
      return json(await k.remove(id, await keys(), { ...w }));
    case "confirm":
      return json(
        await k.confirm(id, {
          ...w,
          action: o.action,
          excludeServers: o.without ? await serverKeys(api, list(o.without) ?? []) : undefined,
        }),
      );
    case "reject":
      return json(await k.reject(id, { ...w, action: o.action, reason: o.reason }));
    case "snooze":
      return json(await k.snooze(id, minutes(o.for ?? "30m"), { ...w, action: o.action }));
    case "undo-edit":
      return json(await k.undoEdit(id, rest[0] as string, { ...w }));
    case "clone":
      return json(await k.clone(id, { ...w, name: o.name, at: when(o.at, tz) as string }));
    case "share":
      return json(await k.share(id));
    case "shares":
      return json(await k.shares(id));
    case "unshare":
      return json(await k.unshare(id, rest[0]));
    case "simulate":
      return json(
        await k.simulate(id, {
          from: when(o.from, tz) as string,
          to: when(o.to?.[0], tz) as string,
        }),
      );
  }
  throw new UsageError(`Unknown campaign command ${c.verb}`);
}
