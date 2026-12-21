// indrava campaign: thin; the work is in the API (campaigns.*), reached through the SDK client.
import { UsageError } from "#/args-error.ts";
import { calendar } from "#/calendar.ts";
import { type CampaignCmd, list, type Result, show, when, zoneOf } from "#/campaign-args.ts";
import { create, fileOf, minutes, serverKeys } from "#/campaign-create.ts";
import { interactive } from "#/campaign-interactive.ts";
import { loadPresets, presetOf, writePresets } from "#/campaign-presets.ts";
import { complete, completion } from "#/complete.ts";
import { notify } from "#/notify.ts";
import { servers } from "#/servers.ts";
import { sdk } from "#/session.ts";

type Row = {
  name?: string;
  server?: string;
  state?: string;
  pings?: string | string[];
  code?: string;
  messageUrl?: string;
  lastError?: string;
  until?: string;
  reason?: string;
  onRelease?: string;
  action?: string;
  dueAt?: string;
};
export type Status = {
  name?: string;
  state: string;
  timezone?: string;
  next?: { at?: string; what?: string };
  servers?: Row[];
  holds?: Row[];
  confirmations?: Row[];
};

/** `campaign status` on one screen. */
export function renderStatus(s: Status, tz = s.timezone ?? "UTC"): string[] {
  const out = [`${s.name ?? "campaign"}  ${s.state}`];
  out.push(
    s.next ? `next: ${s.next.what ?? "-"} at ${show(s.next.at, tz)}` : "next: nothing planned",
  );
  const rows = s.servers ?? [];
  if (rows.length) {
    out.push("", ["SERVER", "STATE", "PINGS", "CODE", "MESSAGE", "LAST ERROR"].join("\t"));
    for (const r of rows)
      out.push(
        [
          r.name ?? r.server ?? "",
          r.state ?? "",
          [r.pings ?? []].flat().join(",") || "-",
          r.code ?? "-",
          r.messageUrl ?? "-",
          r.lastError ?? "",
        ].join("\t"),
      );
  }
  for (const h of s.holds ?? [])
    out.push(
      `HELD ${h.name ?? h.server}: until ${show(h.until, tz)}${h.onRelease ? ` then ${h.onRelease}` : ""}${h.reason ? ` (${h.reason})` : ""}`,
    );
  for (const c of s.confirmations ?? [])
    out.push(`CONFIRM ${c.action ?? ""}: due ${show(c.dueAt, tz)}`);
  return out;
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
      if (o.interactive) return interactive(c, api);
      const { made, tz: zone } = await create(c, api);
      const m = made as Record<string, unknown>;
      if (m.dryRun !== true)
        return { data: made, lines: [`times in ${zone}`, JSON.stringify(made, null, 2)] };
      // a dry run reads like the plan: what it would make, then the full answer
      const at = (v: unknown) => (v ? show(String(v), zone) : "-");
      const holds = (m.holds as { server?: string; until?: string; reason?: string }[]) ?? [];
      return {
        data: made,
        lines: [
          `DRY RUN: nothing saved (times in ${zone})`,
          `CAMPAIGN ${String(m.name)} starts ${at(m.startsAt)}, ends ${at(m.endsAt)}`,
          `THEME ${String(m.theme ?? "auto")}`,
          ...holds.map(
            (h) => `HOLD ${h.server} until ${at(h.until)}${h.reason ? ` (${h.reason})` : ""}`,
          ),
          m.confirmAt ? `CONFIRM start asked at ${at(m.confirmAt)}` : "CONFIRM none",
          JSON.stringify(m.preview, null, 2),
        ],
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
    case "export":
      return json(await k.export(id));
    case "diff":
      return json(await k.diff(id, fileOf(o.file as string)));
    case "move":
      return json(await k.move(id, when(o.at, tz) as string, { ...w }));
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
