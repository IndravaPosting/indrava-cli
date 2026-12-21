// indrava notify add|list|remove: who hears about a campaign, and when.
import { type Api, type CampaignCmd, destination, list } from "#/campaign-args.ts";

const out = (data: unknown) => ({ data, lines: [JSON.stringify(data, null, 2)] });

export async function notify(c: CampaignCmd, api: Api) {
  const o = c.o;
  if (c.verb === "add") {
    // one subscription per destination; a dry run only shows what would be subscribed
    const subs = (o.to ?? []).map(destination).map((to) => ({
      campaign: o.campaign ?? "all",
      to,
      events: list(o.events) ?? [],
      digest: (o.digest ?? "none") as "none" | "hourly",
    }));
    return out(
      c.dryRun
        ? { dryRun: true, subscriptions: subs }
        : await Promise.all(subs.map((s) => api.notifications.subscribe(s))),
    );
  }
  if (c.verb === "remove")
    return out(
      c.dryRun
        ? { dryRun: true, id: c.args[0] }
        : await api.notifications.remove(c.args[0] as string),
    );
  const data = (await api.notifications.list()) as {
    id: string;
    campaign?: string | null;
    destination?: string | null;
    email?: string | null;
    events?: string[];
    digest?: string;
  }[];
  return {
    data,
    lines: data.map((r) =>
      [
        r.id,
        r.campaign ?? "all",
        r.destination ?? r.email ?? "push",
        (r.events ?? []).join(",") || "all",
        r.digest ?? "",
      ].join("\t"),
    ),
  };
}
