// indrava servers hold|release|holds|find: workspace holds (a server kept out of every campaign).
import { type Api, type CampaignCmd, show, when, zoneOf } from "#/campaign-args.ts";
import { serverKeys } from "#/campaign-create.ts";

export async function servers(c: CampaignCmd, api: Api) {
  const o = c.o;
  const w = c.dryRun ? { dryRun: true } : {};
  if (c.verb === "hold" || c.verb === "release") {
    const [server = ""] = await serverKeys(api, c.args);
    const data =
      c.verb === "release"
        ? await api.servers.release(server, w)
        : await api.servers.hold(server, {
            ...w,
            until: when(o.until, o.tz),
            reason: o.reason,
            onRelease: o["on-release"] as never,
          });
    return { data, lines: [JSON.stringify(data, null, 2)] };
  }
  const tz = zoneOf(o.tz);
  if (c.verb === "holds") {
    const rows = (await api.servers.holds()) as {
      server: string;
      name?: string;
      until?: string;
      reason?: string;
      onRelease?: string;
    }[];
    return {
      data: rows,
      lines: rows.map((r) =>
        [r.name ?? r.server, r.server, show(r.until, tz), r.onRelease ?? "", r.reason ?? ""]
          .join("\t")
          .trimEnd(),
      ),
    };
  }
  const rows = (await api.servers.find(c.args.join(" "))) as {
    name: string;
    server?: string;
    tags?: string[];
  }[];
  return {
    data: rows,
    lines: rows.map((r) => [r.name, r.server ?? "", (r.tags ?? []).join(",")].join("\t").trimEnd()),
  };
}
