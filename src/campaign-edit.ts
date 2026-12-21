// `campaign edit`: flags (or an exported campaign.json, or a new broadcast file) as PATCH /campaigns/{id}'s body.
import type { CampaignDiff, CampaignEdit } from "@indrava/sdk";
import { UsageError } from "#/args-error.ts";
import { type Api, type CampaignCmd, list, when } from "#/campaign-args.ts";
import { fileOf, flagSettings, isExport, preparePost, serverKeys } from "#/campaign-create.ts";

type Obj = Record<string, unknown>;

/** An export's fields as an edit: everything it says replaces what the campaign has. */
function fromExport(f: Obj): CampaignEdit {
  const config = (f.config ?? {}) as Obj;
  const hours = config.lengthHours as number | null | undefined;
  return {
    name: f.name as string,
    at: f.at as string,
    tz: f.tz as string,
    file: f.file as Obj,
    ...(f.post !== undefined && { post: f.post as Obj }),
    ...(config.theme !== undefined && { theme: config.theme as string }),
    spread: (config.spread as CampaignEdit["spread"]) ?? null,
    confirm: (config.confirm as CampaignEdit["confirm"]) ?? null,
    holds: (config.holds as CampaignEdit["holds"]) ?? [],
    ...(hours !== undefined && {
      endsAt:
        hours === null
          ? null
          : new Date(+new Date(f.at as string) + hours * 3_600_000).toISOString(),
    }),
  };
}

export async function editBody(c: CampaignCmd, api: Api, apiUrl: string): Promise<CampaignEdit> {
  const o = c.o;
  const id = c.args[0] as string;
  // the version makes a stale edit a 409; a broadcast file is planned at the current start
  const cur = o.version && !o.file ? {} : ((await api.campaign.export(id)) as Obj);
  const tz = o.tz ?? (cur.tz as string | undefined);
  let body: CampaignEdit = {};
  if (o.file) {
    const file = fileOf(o.file);
    if (isExport(file)) body = fromExport(file);
    else {
      const at = when(o.at, tz) ?? (cur.at as string);
      const { extra } = await preparePost(c, api, apiUrl, file, at);
      body = { file, ...extra };
    }
  }
  if (o.at) body.at = when(o.at, tz);
  if (o["only-start"]) body.onlyStart = true;
  if (o.tz) body.tz = o.tz;
  if (o.ends) body.endsAt = o.ends === "none" ? null : when(o.ends, tz);
  if (o.name) body.name = o.name;
  if (o.theme) body.theme = o.theme;
  if (o.force) body.force = true;
  // --spread none clears it (sends spread: null)
  const noSpread = o.spread === "none";
  const { settings } = await flagSettings(
    noSpread ? { ...o, spread: undefined } : o,
    api,
    tz ?? "UTC",
  );
  if (noSpread) body.spread = null;
  else if (settings.spread) body.spread = settings.spread as CampaignEdit["spread"];
  if (settings.confirm)
    body.confirm = o.confirm === "none" ? null : (settings.confirm as CampaignEdit["confirm"]);
  // the server upserts: a server already held keeps its hold, changed in place
  if (settings.holds) body.holdsAdd = settings.holds as CampaignEdit["holdsAdd"];
  if (o.unhold) body.holdsRemove = await serverKeys(api, list(o.unhold) ?? []);
  const version = o.version ? Number(o.version) : (cur.version as number | undefined);
  if (o.version && !Number.isInteger(version)) throw new UsageError("--version takes a number");
  return { ...body, ...(version !== undefined && { version }), ...(c.dryRun && { dryRun: true }) };
}

const str = (v: unknown) => (v === undefined ? "-" : typeof v === "string" ? v : JSON.stringify(v));

/** `FIELD [server] old -> new` per change, then REFUSED lines; a dry run says nothing changed. */
export const diffLines = (r: CampaignDiff): string[] => [
  ...(r.diff ?? []).map(
    (d) =>
      `${d.field.toUpperCase()}${d.server ? ` ${d.server}` : ""} ${str(d.old)} -> ${str(d.new)}`,
  ),
  ...(r.refused ?? []).map((x) => `REFUSED ${x.field}: ${x.why}`),
  ...(r.diff?.length || r.refused?.length ? [] : ["no change"]),
  ...(r.dryRun ? ["DRY RUN: nothing changed"] : [`version ${r.version}`]),
];
