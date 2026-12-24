// indrava calendar: what sends in the next days, holds and conflicts; --ics for a calendar app.
import { type Api, type CampaignCmd, show, when, zoneOf } from "#/campaign-args.ts";
import { shortId } from "#/request-helpers.ts";

type Answer = {
  from: string;
  to: string;
  runs: { id: string; name: string; state: string; sendAt: string; endsAt?: string }[];
  sends: { runId: string; serverKey: string; sendAt: string; state: string }[];
  holds: { server: string; until: string | null; reason?: string }[];
  conflicts: { runId: string; server: string; at: string; problem: string }[];
};

export async function calendar(c: CampaignCmd, api: Api) {
  const tz = zoneOf(c.o.tz);
  const from = when(c.o.from, tz);
  if (c.o.ics) {
    const data = (await api.calendar.ics({
      ...(c.o.days && { days: Number(c.o.days) }),
      ...(from && { from }),
    })) as { ics: string };
    return { data, lines: [data.ics] };
  }
  const data = (await api.calendar.list({
    days: Number(c.o.days ?? 14),
    ...(from && { from }),
  })) as Answer;
  const name = new Map(data.runs.map((r) => [r.id, r.name]));
  const bad = new Map(data.conflicts.map((x) => [`${x.runId}/${x.server}`, x.problem]));
  return {
    data,
    lines: [
      `times in ${tz}`,
      ...data.sends.map((s) => {
        const p = bad.get(`${s.runId}/${s.serverKey}`);
        return [
          show(s.sendAt, tz),
          name.get(s.runId) ?? shortId(s.runId),
          s.serverKey,
          p ? `CONFLICT ${p}` : "",
        ]
          .join("\t")
          .trimEnd();
      }),
      ...data.holds.map((h) =>
        `${show(h.until ?? undefined, tz)}\thold ends\t${h.server}\t${h.reason ?? ""}`.trimEnd(),
      ),
    ],
  };
}
