// `campaign create`: the file, the flags and a preset become the API's body; notify words become subscriptions.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import {
  type BroadcastCheck,
  type BroadcastPlan,
  type CampaignBlock,
  campaignConfig,
  checkBroadcast,
  type PreparedBroadcast,
  planOf,
  prepareBroadcast,
  sendBody,
} from "@indrava/sdk";
import { parse as yaml } from "yaml";
import { UsageError } from "#/args-error.ts";
import { broadcastHost, planLines } from "#/broadcast.ts";
import { type Api, type CampaignCmd, destination, list, when, zoneOf } from "#/campaign-args.ts";
import { applyPreset, loadPresets, resolveServers } from "#/campaign-presets.ts";

export const fileOf = (path: string): Record<string, unknown> => {
  try {
    return yaml(readFileSync(path, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT")
      throw new UsageError(`${path}: no such file`);
    throw e;
  }
};

/** "10m", "2h", "90" (minutes) as minutes. */
export function minutes(text: string, flag = "--for"): number {
  const m = /^(\d+)\s*([mh]?)$/.exec(text.trim());
  if (!m) throw new UsageError(`${flag} takes a length like 30m or 2h`);
  return Number(m[1]) * (m[2] === "h" ? 60 : 1);
}

/** --lead/--timeout as the API reads them: "1h", "30m", "2d" or groups like "1h30m". */
export function span(text: string, flag: string): string {
  if (!/^(\s*\d+\s*[mhd])+\s*$/.test(text))
    throw new UsageError(`${flag} takes a length like 30m, 2h, 1d or 1h30m`);
  return text.replace(/\s+/g, "");
}

export const finder = (api: Api) => async (text: string) =>
  (await api.servers.find(text)) as {
    name: string;
    key?: string | null;
    tags?: string[];
    serverMemberCount?: number | null;
  }[];

/** Server words (names, @tag, @alias) as the keys the API takes. */
export const serverKeys = (api: Api, words: string[]) =>
  resolveServers(words, finder(api), loadPresets().aliases);

/** A file `campaign export` wrote: `create`'s input itself, not a broadcast file. */
export const isExport = (f: Record<string, unknown>) =>
  !!f.config && typeof f.at === "string" && typeof f.file === "object";

/** --hold, --exclude, --only, --confirm and --spread as the API's holds, exclude, only, confirm and spread. */
export async function flagSettings(o: CampaignCmd["o"], api: Api, tz: string) {
  const out: Record<string, unknown> = {};
  const names: Record<string, string> = {};
  // not part of the campaign at all (no hold to release); --only none: the whole group again
  if (o.exclude) out.exclude = await serverKeys(api, list(o.exclude) ?? []);
  if (o.only) out.only = o.only === "none" ? [] : await serverKeys(api, list(o.only) ?? []);
  if (o.hold) {
    const until = when(o.until, tz);
    // a word that is one server keeps the name typed, for the dry run's HOLD lines
    for (const w of list(o.hold) ?? []) {
      const k = await serverKeys(api, [w]);
      if (k.length === 1) names[k[0] as string] = w;
    }
    out.holds = (await serverKeys(api, list(o.hold) ?? [])).map((server) => ({
      server,
      ...(until && { until }),
      ...(o["on-release"] && { onRelease: o["on-release"] }),
      ...(o.reason && { reason: o.reason }),
    }));
  }
  if (o.confirm) {
    const before = list(o.confirm) ?? [];
    out.confirm = {
      before:
        before.length === 1 && ["all", "none"].includes(before[0] as string) ? before[0] : before,
      ...(o.lead && { lead: span(o.lead, "--lead") }),
      ...(o.timeout && { timeout: span(o.timeout, "--timeout") }),
      ...(o["on-timeout"] && { onTimeout: o["on-timeout"] }),
      ...(o.by && { by: list(o.by) }),
    };
  }
  if (o.spread)
    out.spread = {
      minutes: minutes(o.spread, "--spread"),
      ...(o["spread-order"] && { order: o["spread-order"] }),
    };
  return { settings: out, names };
}

/** A broadcast file (parts and a group) goes out as `broadcast send` would send it, prepared here. */
export async function preparePost(
  c: CampaignCmd,
  api: Api,
  apiUrl: string,
  file: Record<string, unknown>,
  at: string,
) {
  if (!Array.isArray(file.parts)) return {};
  const r = await prepareBroadcast(api, broadcastHost(apiUrl), c.o.file as string, {
    at: new Date(at),
    test: c.o.test,
  });
  const plan = planOf(r, await checkBroadcast(api, r, { sendAt: new Date(at) }));
  if (!plan.ready && !c.dryRun)
    throw new UsageError(planLines(plan.prepared, plan.check).join("\n"));
  return {
    plan,
    extra: {
      // the theme is picked when it sends (as a send without --at), unless the file names one
      // with the file's timed edits and replies: the server makes them for each post it sends
      post: sendBody(
        plan.prepared,
        plan.prepared.base.themes ? { theme: file.theme ?? "auto" } : {},
        { later: true },
      ),
      ...(plan.prepared.to.clientId && { clientId: plan.prepared.to.clientId }),
    },
  };
}

/** The body of `POST /campaigns` from the file, the flags and the preset, and the notify words. */
export async function createBody(c: CampaignCmd, api: Api, apiUrl: string) {
  const o = c.o;
  if (o.preset) applyPreset(o, o.preset, loadPresets());
  const path = o.file as string;
  const file = fileOf(path);
  const exported = isExport(file);
  const block = (exported ? {} : (file.campaign ?? {})) as CampaignBlock;
  const tz = o.tz ?? (exported ? (file.tz as string) : block.tz) ?? zoneOf();
  const at = o.at ? when(o.at, tz) : exported ? (file.at as string) : when(block.at, tz);
  if (!at)
    throw new UsageError(
      'A campaign needs a start: --at "tomorrow 6pm" (or `at` in its campaign block)',
    );
  const config = exported ? { ...(file.config as object) } : campaignConfig(block, new Date(at));
  if (o.ends === "none") config.lengthHours = null;
  else if (o.ends)
    config.lengthHours = Math.max(
      1,
      Math.ceil((+new Date(when(o.ends, tz) as string) - +new Date(at)) / 3_600_000),
    );
  const { settings, names } = await flagSettings(o, api, tz);
  Object.assign(config, settings);
  const notify = [...(block.notify ?? []), ...(o.notify ?? [])].map(destination);
  // an export carries its prepared post already
  const { plan, extra } = exported ? {} : await preparePost(c, api, apiUrl, file, at);
  const body = {
    ...(exported && { ...file, version: undefined }),
    file: exported ? (file.file as Record<string, unknown>) : file,
    name:
      o.name ??
      (exported ? (file.name as string) : block.name) ??
      basename(path).replace(/\.\w+$/, ""),
    at,
    tz,
    config,
    ...(o.test && { test: true }),
    ...extra,
  };
  return { body, notify, plan, names };
}

/** The prepared file as the campaign sends it: without the partners the campaign leaves out. */
function withoutPartners(p: PreparedBroadcast, ids: string[]): PreparedBroadcast {
  const had = (p.m.settings as { exclude?: unknown[] }).exclude ?? [];
  const rules = ids.map((partner) => ({ partner, from: "post", source: "run" }));
  return { ...p, m: { ...p.m, settings: { ...p.m.settings, exclude: [...had, ...rules] } } };
}
/** Without the plan's own WARN per left-out partner: the dry run says EXCLUDE / ONLY per server. */
const quiet = (c: BroadcastCheck, out: string[]): BroadcastCheck =>
  out.length
    ? { ...c, problems: c.problems.filter((x) => !/^EXCLUDE .* \(run: /.test(x.message)) }
    : c;

/** Creates (or, with `dryRun`, plans) the campaign, then subscribes the notify words to it. */
export async function create(c: CampaignCmd, api: Api, apiUrl: string) {
  const { body, notify, plan, names } = await createBody(c, api, apiUrl);
  const dryRun = c.dryRun || undefined;
  const made = (await api.campaign.create({ ...body, ...(dryRun && { dryRun }) })) as {
    id?: string;
    name?: string;
    lateWaves?: { server: string; at?: string }[];
    excluded?: { partners?: { id: string }[] }[];
  };
  // a server sent in a late wave (held, standing hold or the file's) gets its code as of its
  // release: the server's answer says when, so the plan's codes are asked again for those times
  // the server answers each late wave with the held server's key
  const sendAtOf = Object.fromEntries(
    (made.lateWaves ?? []).filter((w) => w.at).map((w) => [w.server, new Date(w.at as string)]),
  );
  // the servers `--exclude` or `--only` leaves out are not in the plan either: its counts,
  // pings and codes are the campaign's (the server answers who they are)
  const out = (made.excluded ?? []).flatMap((s) => s.partners ?? []).map((p) => p.id);
  const prepared = plan && out.length ? withoutPartners(plan.prepared, out) : plan?.prepared;
  const replanned =
    plan && prepared && (Object.keys(sendAtOf).length || out.length)
      ? planOf(
          prepared,
          quiet(await checkBroadcast(api, prepared, { sendAt: new Date(body.at), sendAtOf }), out),
        )
      : plan;
  if (!dryRun && made.id)
    for (const to of notify) await api.notifications.subscribe({ campaign: made.id, to });
  return { made, notify, tz: body.tz, plan: replanned as BroadcastPlan | undefined, names };
}
