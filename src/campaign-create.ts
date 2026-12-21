// `campaign create`: the file, the flags and a preset become the API's body; notify words become subscriptions.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import {
  type BroadcastPlan,
  type CampaignBlock,
  campaignConfig,
  checkBroadcast,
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

/** The body of `POST /campaigns` from the file, the flags and the preset, and the notify words. */
export async function createBody(c: CampaignCmd, api: Api, apiUrl: string) {
  const o = c.o;
  if (o.preset) applyPreset(o, o.preset, loadPresets());
  const path = o.file as string;
  const file = fileOf(path);
  const block = (file.campaign ?? {}) as CampaignBlock;
  const tz = o.tz ?? block.tz ?? zoneOf();
  const at = when(o.at ?? block.at, tz);
  if (!at)
    throw new UsageError(
      'A campaign needs a start: --at "tomorrow 6pm" (or `at` in its campaign block)',
    );
  const config = campaignConfig(block, new Date(at));
  if (o.ends === "none") config.lengthHours = null;
  else if (o.ends)
    config.lengthHours = Math.max(
      1,
      Math.ceil((+new Date(when(o.ends, tz) as string) - +new Date(at)) / 3_600_000),
    );
  const names: Record<string, string> = {};
  if (o.hold) {
    const until = when(o.until, tz);
    // a word that is one server keeps the name typed, for the dry run's HOLD lines
    for (const w of list(o.hold) ?? []) {
      const k = await serverKeys(api, [w]);
      if (k.length === 1) names[k[0] as string] = w;
    }
    config.holds = (await serverKeys(api, list(o.hold) ?? [])).map((server) => ({
      server,
      ...(until && { until }),
      ...(o["on-release"] && { onRelease: o["on-release"] }),
      ...(o.reason && { reason: o.reason }),
    }));
  }
  if (o.confirm) {
    const before = list(o.confirm) ?? [];
    config.confirm = {
      before:
        before.length === 1 && ["all", "none"].includes(before[0] as string) ? before[0] : before,
      ...(o.lead && { lead: o.lead }),
      ...(o.timeout && { timeout: o.timeout }),
      ...(o["on-timeout"] && { onTimeout: o["on-timeout"] }),
    };
  }
  if (o.spread)
    config.spread = {
      minutes: minutes(o.spread, "--spread"),
      ...(o["spread-order"] && { order: o["spread-order"] }),
    };
  const notify = [...(block.notify ?? []), ...(o.notify ?? [])].map(destination);
  // a broadcast file (parts and a group) goes out as `broadcast send` would send it, prepared here
  const plan = Array.isArray(file.parts)
    ? await (async () => {
        const r = await prepareBroadcast(api, broadcastHost(apiUrl), path, {
          at: new Date(at),
          test: o.test,
        });
        return planOf(r, await checkBroadcast(api, r, { sendAt: new Date(at) }));
      })()
    : undefined;
  if (plan && !plan.ready && !c.dryRun)
    throw new UsageError(planLines(plan.prepared, plan.check).join("\n"));
  const body = {
    file,
    name: o.name ?? block.name ?? basename(path).replace(/\.\w+$/, ""),
    at,
    tz,
    config,
    ...(o.test && { test: true }),
    ...(plan && {
      // the theme is picked when it sends (as a send without --at), unless the file names one
      // with the file's timed edits and replies: the server makes them for each post it sends
      post: sendBody(
        plan.prepared,
        plan.prepared.base.themes ? { theme: file.theme ?? "auto" } : {},
        { later: true },
      ),
      ...(plan.prepared.to.clientId && { clientId: plan.prepared.to.clientId }),
    }),
  };
  return { body, notify, plan, names };
}

/** Creates (or, with `dryRun`, plans) the campaign, then subscribes the notify words to it. */
export async function create(c: CampaignCmd, api: Api, apiUrl: string) {
  const { body, notify, plan, names } = await createBody(c, api, apiUrl);
  const dryRun = c.dryRun || undefined;
  const made = (await api.campaign.create({ ...body, ...(dryRun && { dryRun }) })) as {
    id?: string;
    name?: string;
    lateWaves?: { server: string; at?: string }[];
  };
  // a server sent in a late wave (held, standing hold or the file's) gets its code as of its
  // release: the server's answer says when, so the plan's codes are asked again for those times
  // the server answers each late wave with the held server's key
  const sendAtOf = Object.fromEntries(
    (made.lateWaves ?? []).filter((w) => w.at).map((w) => [w.server, new Date(w.at as string)]),
  );
  const replanned =
    plan && Object.keys(sendAtOf).length
      ? planOf(
          plan.prepared,
          await checkBroadcast(api, plan.prepared, { sendAt: new Date(body.at), sendAtOf }),
        )
      : plan;
  if (!dryRun && made.id)
    for (const to of notify) await api.notifications.subscribe({ campaign: made.id, to });
  return { made, notify, tz: body.tz, plan: replanned as BroadcastPlan | undefined, names };
}
