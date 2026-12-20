import { spawn } from "node:child_process";
import { UsageError } from "#/args.ts";
import type { Command } from "#/args-types.ts";
import { type Channel, channelLabel } from "#/prepare.ts";
import { clientId, dryRun } from "#/request-helpers.ts";
import { api } from "#/session.ts";
import { type ChannelPreview, channelRows, previewRows } from "#/wait.ts";

/** channels connect: a one-provider invite link, an OAuth sign-in URL, or typed fields. */
export async function channelsConnect(cmd: Command & { name: "channels connect" }, apiUrl: string) {
  const send = <T>(path: string, body: unknown) => api<T>(apiUrl, "POST", path, body);
  const dry = (path: string, body: unknown) =>
    dryRun(apiUrl, { method: "POST", path, body: JSON.stringify(body) });
  if (cmd.invite) {
    const body = {
      provider: cmd.provider,
      ...(cmd.clientName && { clientId: await clientId(apiUrl, cmd.clientName) }),
      ...(cmd.expiresIn && { expiresIn: cmd.expiresIn }),
    };
    if (cmd.dryRun) return dry("/channels/invites", body);
    const invite = await send<{ id: string; url: string; expiresAt?: string }>(
      "/channels/invites",
      body,
    );
    console.error("Send this link to the account's owner:");
    return { data: invite, lines: [invite.url] };
  }
  type Field = { key: string; label: string; optional?: boolean };
  const providers = await api<
    { id: string; connect: "oauth" | "fields"; connectFields: Field[]; oauthFields?: Field[] }[]
  >(apiUrl, "GET", "/channels/providers");
  const p = providers.find((x) => x.id === cmd.provider);
  if (!p)
    throw new UsageError(
      `Unknown provider "${cmd.provider}"; one of: ${providers.map((x) => x.id).join(", ")}`,
    );
  const wanted = (p.connect === "oauth" ? p.oauthFields : p.connectFields) ?? [];
  const missing = wanted.filter((f) => !f.optional && !(f.key in cmd.fields));
  if (missing.length)
    throw new UsageError(
      [
        `${p.id} needs these fields (--field key=value):`,
        ...wanted.map((f) => `  ${f.key}\t${f.label}${f.optional ? " (optional)" : ""}`),
      ].join("\n"),
    );
  if (p.connect === "fields") {
    const body = { provider: p.id, credentials: cmd.fields };
    if (cmd.dryRun) return dry("/channels/connect", body);
    const c = await send<Channel & { status: string }>("/channels/connect", body);
    return { data: c, lines: [`Connected ${channelLabel(c)} (${c.id})`] };
  }
  const body = { provider: p.id, fields: cmd.fields };
  if (cmd.dryRun) return dry("/channels/oauth/start", body);
  const start = await send<{ url: string; connectionId: string }>("/channels/oauth/start", body);
  console.error(
    `Sign in at the URL below; the app's Channels screen finishes the connection (or: indrava connections complete --connection-id ${start.connectionId})`,
  );
  if (cmd.open && process.stdout.isTTY)
    spawn(process.platform === "darwin" ? "open" : "xdg-open", [start.url], {
      stdio: "ignore",
      detached: true,
    })
      .on("error", () => {})
      .unref();
  return { data: start, lines: [start.url] };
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
