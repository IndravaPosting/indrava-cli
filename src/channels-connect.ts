import { spawn } from "node:child_process";
import { type Channel, channelLabel, connectChannel, planConnect } from "@indrava/sdk";
import type { Command } from "#/args-types.ts";
import { setId } from "#/channel-sets.ts";
import { buildRequest } from "#/operations.ts";
import { clientId, dryRun } from "#/request-helpers.ts";
import { sdk } from "#/session.ts";
import { type ChannelPreview, channelRows, previewRows } from "#/wait.ts";

/** channels connect: a one-provider invite link, an OAuth sign-in URL, or typed fields. */
export async function channelsConnect(cmd: Command & { name: "channels connect" }, apiUrl: string) {
  const client = sdk(apiUrl);
  const plan = await planConnect(client, {
    provider: cmd.provider,
    invite: cmd.invite,
    fields: cmd.fields,
    ...(cmd.invite && cmd.clientName && { clientId: await clientId(apiUrl, cmd.clientName) }),
    ...(cmd.expiresIn && { expiresIn: cmd.expiresIn }),
    ...(cmd.addToSet && { addToSetId: await setId(apiUrl, cmd.addToSet) }),
    ...(cmd.templateFrom && { templateFromChannelId: cmd.templateFrom }),
  });
  if (cmd.dryRun) return dryRun(apiUrl, buildRequest(plan.operation, plan.input));
  const done = await connectChannel(client, plan);
  switch (done.kind) {
    case "invite":
      console.error("Send this link to the account's owner:");
      return { data: done.data, lines: [done.data.url] };
    case "fields": {
      const c = done.data as Channel;
      return { data: c, lines: [`Connected ${channelLabel(c)} (${c.id})`] };
    }
    case "oauth":
      console.error(
        `Sign in at the URL below; the app's Channels screen finishes the connection (or: indrava connections complete --connection-id ${done.data.connectionId})`,
      );
      if (cmd.open && process.stdout.isTTY)
        spawn(process.platform === "darwin" ? "open" : "xdg-open", [done.data.url], {
          stdio: "ignore",
          detached: true,
        })
          .on("error", () => {})
          .unref();
      return { data: done.data, lines: [done.data.url] };
  }
}

export type Skipped = { skipped?: { channel: string; code: string; message: string }[] };
/** Each channel the API left out (`skipped`), with its reason. */
export const leftOut = (data: unknown) =>
  ((data as Skipped).skipped ?? []).map((s) => `Left out ${s.channel} (${s.code}): ${s.message}`);

type PatchDry = {
  before?: { channelId: string; parts: string[] }[];
  channels?: { channelId: string; name?: string; parts?: { text: string }[] }[];
  problems?: { message: string; severity?: string }[];
};
/** A patch's dry run as before/after per channel (a batch: per post). */
export function patchDiff(data: unknown): string[] {
  const many = data as {
    changed?: { id: string; answer: PatchDry }[];
    failed?: { id: string; message: string }[];
  };
  if (many.changed)
    return [
      ...many.changed.flatMap((c) => [`post ${c.id}`, ...patchDiff(c.answer).map((l) => `  ${l}`)]),
      ...(many.failed ?? []).map((f) => `post ${f.id}: refused: ${f.message}`),
    ];
  const d = data as PatchDry;
  return (d.channels ?? [])
    .flatMap((c) => {
      const before = d.before?.find((b) => b.channelId === c.channelId)?.parts ?? [];
      const after = (c.parts ?? []).map((p) => p.text);
      if (before.join("\u0000") === after.join("\u0000"))
        return [`${c.name ?? c.channelId}: unchanged`];
      return [
        `${c.name ?? c.channelId}:`,
        ...before.map((t, i) => `  - [${i}] ${t.replaceAll("\n", " ⏎ ")}`),
        ...after.map((t, i) => `  + [${i}] ${t.replaceAll("\n", " ⏎ ")}`),
      ];
    })
    .concat(
      (d.problems ?? []).filter((p) => !p.severity).map((p) => `would be refused: ${p.message}`),
    );
}

/** The answer of POST /posts with dryRun as a table: `channels[]`, else the older `problems`. */
export function previewTable(
  data: { channels?: ChannelPreview[]; problems?: Parameters<typeof previewRows>[0] },
  channels: Channel[],
) {
  const table = data.channels
    ? channelRows(data.channels, channels)
    : previewRows(data.problems ?? [], channels);
  const head = data.channels
    ? ["channel", "text", "link", "first comment", "pin", "problems"]
    : ["channel", "text", "link", "first comment", "cover", "problems"];
  return { table, lines: [head, ...table.map(Object.values)].map((r) => r.join("\t")) };
}
