// `campaign edit`: flags (or an exported campaign.json, or a new broadcast file) as PATCH /campaigns/{id}'s body.
import type { CampaignDiff, CampaignEdit, CampaignVersion } from "@indrava/sdk";
import { UsageError } from "#/args-error.ts";
import { type Api, type CampaignCmd, destination, list, show, when } from "#/campaign-args.ts";
import { fileOf, flagSettings, isExport, preparePost, serverKeys } from "#/campaign-create.ts";

type Obj = Record<string, unknown>;

/** An export's fields as an edit: everything it says replaces what the campaign has. */
function fromExport(f: Obj): CampaignEdit {
  const { theme, spread, confirm, holds, lengthHours, ...rest } = (f.config ?? {}) as Obj;
  const config = { theme, spread, confirm, holds };
  const hours = lengthHours as number | null | undefined;
  return {
    name: f.name as string,
    at: f.at as string,
    tz: f.tz as string,
    // settings without a field of their own (codeProgram, pings, audience, onProblem...) go as the file's campaign block
    file: Object.keys(rest).length ? { ...(f.file as Obj), campaign: rest } : (f.file as Obj),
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
  if (o.test)
    throw new UsageError(
      "A campaign cannot become a test one: use campaign promote for test to live",
    );
  if (o.preset) throw new UsageError("--preset is for campaign create: name the flags to change");
  // the version makes a stale edit a 409; a broadcast file is planned at the current start
  const cur: Obj =
    o.version && !o.file
      ? // dates are still read in the campaign's zone
        o.tz
        ? {}
        : { tz: ((await api.campaign.status(id)) as Obj).timezone }
      : ((await api.campaign.export(id)) as Obj);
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
  if (o.notify) body.notify = o.notify.map(destination);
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
  // --exclude adds to the servers left out, --include takes them back, --only replaces the only-list
  if (settings.exclude) body.excludeAdd = settings.exclude as string[];
  if (settings.only) body.only = settings.only as string[];
  if (o.include) body.include = await serverKeys(api, list(o.include) ?? []);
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
  ...(r.refused ?? []).map((x) => `REFUSED ${x.field}${x.server ? ` ${x.server}` : ""}: ${x.why}`),
  ...(r.diff?.length || r.refused?.length ? [] : ["no change"]),
  ...(r.dryRun ? ["DRY RUN: nothing changed"] : [`version ${r.version}`]),
];

/** The body's fields under the names the versions list uses. */
const touched = (b: CampaignEdit) =>
  Object.keys(b)
    .filter((k) => !["version", "dryRun", "force", "onlyStart"].includes(k))
    .map((k) =>
      k.startsWith("holds")
        ? "holds"
        : k === "endsAt"
          ? "ends"
          : ["excludeAdd", "include"].includes(k)
            ? "exclude"
            : k,
    );

export const versionLine = (v: CampaignVersion, tz = "UTC") =>
  `v${v.version}\t${show(v.at, tz)}\t${v.by ?? "-"}\t${v.fields.join(",") || "-"}`;

/**
 * PATCH; on a 409 campaign_changed (the CLI read the version itself), the versions since are
 * shown and the edit is sent once more at the new version, unless it touches a field they changed.
 */
export async function edit(c: CampaignCmd, api: Api, apiUrl: string) {
  const id = c.args[0] as string;
  const body = await editBody(c, api, apiUrl);
  try {
    return { r: await api.campaign.edit(id, body), lines: [] as string[] };
  } catch (e) {
    if (c.o.version || (e as { code?: string }).code !== "campaign_changed") throw e;
    const since = (await api.campaign.versions(id)).filter((v) => v.version > (body.version ?? 0));
    const lines = ["changed since it was read:", ...since.map((v) => versionLine(v, c.o.tz))];
    const changed = new Set(since.flatMap((v) => v.fields));
    const clash = touched(body).filter((f) => changed.has(f));
    const last = since.at(-1)?.version;
    if (clash.length || last === undefined)
      throw new UsageError(
        [
          ...lines,
          `Not applied: ${clash.join(", ") || "the campaign"} changed meanwhile. Read it again (campaign status) and edit.`,
        ].join("\n"),
      );
    return { r: await api.campaign.edit(id, { ...body, version: last }), lines };
  }
}
