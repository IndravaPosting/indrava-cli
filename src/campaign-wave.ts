// What `campaign release|unhold|add` prints: every message the wave sends (the API's `willSend`)
// and who is left out and why (`skipped`), before (--dry-run) and after. On a campaign that has
// sent, the wave is shown first and a person says yes (`sendWave`): one message per server.
import { ask } from "#/broadcast.ts";
import { shortId } from "#/request-helpers.ts";

export type Wave = {
  dryRun?: boolean;
  willSend?: { serverKey: string; serverName?: string; partnerName: string; parts: number }[];
  skipped?: { serverKey: string; partnerName: string; reason: string }[];
  refused?: { server?: string; why: string }[];
  /** the campaign has sent its message somewhere (an API before 2026-12-23 does not say) */
  hasSent?: boolean;
  alreadyHasIt?: { serverKey: string; serverName?: string }[];
  again?: { serverKey: string; partnerId?: unknown; status?: unknown; reason?: unknown }[];
  skippedPast?: { kind: string; ref: string; at: string }[];
};

const HAS_IT = "already_has_it";

/** After the first send: exactly who the wave sends to and who has the message, then the refused. */
export function afterSendLines(r: Wave, again: string[] = []): string[] {
  const go = (r.willSend ?? []).map((w) => `${w.serverName || w.serverKey} (${w.partnerName})`);
  const has = new Set((r.alreadyHasIt ?? []).map((s) => s.serverName || s.serverKey));
  return [
    `will send to: ${go.join(", ") || "nobody"}`,
    `already has it, will not send: ${[...has].join(", ") || "nobody"}`,
    ...(again.length ? [`will send a SECOND copy to: ${again.join(", ")}`] : []),
    ...(r.skipped ?? []).flatMap((s) =>
      s.reason === HAS_IT ? [] : [`refused: ${s.serverKey} ${s.partnerName}: ${s.reason}`],
    ),
    ...(r.refused ?? []).flatMap((x) => (x.server ? [`refused: ${x.server}: ${x.why}`] : [])),
    ...(r.skippedPast ?? []).map((p) => `past, not sent to a late server: ${p.kind} ${p.ref}`),
  ];
}

/**
 * Runs a release, unhold or add. On a campaign that has sent (or with --again) the wave is read
 * first (a dry run) and shown, and a person says yes: on a terminal by answering, anywhere else
 * with --yes. `--dry-run` shows it and stops. A campaign that has not sent runs as it always did.
 */
export async function sendWave<R extends Wave>(
  call: (o: { dryRun?: true }) => Promise<R>,
  c: { dryRun?: boolean; yes?: boolean; again?: string[] },
): Promise<{ r: R; before: string[] }> {
  const asks = (r: Wave) => !!r.hasSent || !!c.again?.length;
  if (c.dryRun) {
    const r = await call({ dryRun: true });
    const shown = ["DRY RUN: nothing changed", ...afterSendLines(r, c.again)];
    return { r, before: asks(r) ? shown : [] };
  }
  if (!c.yes) {
    const plan = await call({ dryRun: true });
    if (asks(plan)) await ask(afterSendLines(plan, c.again).join("\n"), false);
  }
  return { r: await call({}), before: [] };
}

/** `did`: "sent to" when the servers go at once, "released" when they go at the campaign's own time. */
export function waveLines(r: Wave, did: "sent to" | "released" = "sent to"): string[] {
  const go = r.willSend ?? [];
  const names = [...new Set(go.map((w) => w.partnerName))];
  return [
    ...(r.dryRun
      ? [
          "DRY RUN: nothing changed",
          ...go.map(
            (w) =>
              `WOULD SEND ${w.serverName || w.serverKey} ${w.partnerName} (${w.parts} ${w.parts === 1 ? "part" : "parts"})`,
          ),
          ...(go.length ? [] : ["WOULD SEND nobody"]),
        ]
      : [
          `${did} ${go.length} ${go.length === 1 ? "partner" : "partners"}${names.length ? `: ${names.join(", ")}` : ""}`,
        ]),
    ...(r.skipped ?? []).map((s) => `SKIP ${s.serverKey} ${s.partnerName}: ${s.reason}`),
    ...(r.refused ?? []).flatMap((x) => (x.server ? [`REFUSED ${x.server}: ${x.why}`] : [])),
    ...(r.again ?? []).map((a) =>
      [
        r.dryRun ? "WOULD SEND AGAIN" : "SENT AGAIN",
        a.serverKey,
        shortId(a.partnerId),
        a.reason ?? a.status,
      ]
        .filter(Boolean)
        .join(" "),
    ),
  ];
}
