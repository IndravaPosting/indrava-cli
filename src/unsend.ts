// `indrava posts unsend`: deletes a broadcast's sent messages from Discord.
// `indrava posts resend`: sends its parts again to partners whose webhook was replaced.
import { resendBroadcast, unsendBroadcast } from "@indrava/sdk";
import { type Answer, ask } from "#/broadcast.ts";
import type { Resend, Unsend } from "#/broadcast-args.ts";
import { shortId } from "#/request-helpers.ts";
import { api, sdk } from "#/session.ts";

/** Deletes a broadcast's messages from Discord: all, some partners' or one part's. */
export async function unsend(cmd: Unsend, apiUrl: string): Promise<Answer> {
  if (cmd.superseded) return unsendSuperseded(cmd, apiUrl);
  const r = await unsendBroadcast(sdk(apiUrl), cmd.id, {
    partners: cmd.partners,
    part: cmd.part,
    confirm: (question) => ask(question, cmd.yes),
  });
  return {
    data: r.results,
    lines: [
      `${r.deleted} of ${r.results.length} messages deleted`,
      ...r.results
        .filter((x) => x.status !== "deleted")
        .map(
          (x) =>
            `${x.status.toUpperCase()}\tpart ${x.partIndex + 1}\t${shortId(x.partnerId)}\t${x.reason ?? ""}`,
        ),
    ],
    code: r.exitCode,
  };
}

type Old = {
  partnerId: string;
  partIndex: number;
  serverKey: string | null;
  messageId: string;
  status: string;
  reason?: string;
};
/** Deletes only the older copies a resend or late send left behind; the current message stays. */
async function unsendSuperseded(cmd: Unsend, apiUrl: string): Promise<Answer> {
  const who = cmd.partners.length ? `at ${cmd.partners.join(", ")}` : "at every partner";
  if (!cmd.dryRun)
    await ask(
      `This deletes the superseded (older) copies of post ${cmd.id} ${who}; the current messages stay. It cannot be undone.`,
      cmd.yes,
    );
  const rows = await api<Old[]>(
    apiUrl,
    "DELETE",
    `/broadcasts/posts/${encodeURIComponent(cmd.id)}`,
    {
      superseded: true,
      ...(cmd.partners.length && { partnerIds: cmd.partners }),
      ...(cmd.part && { partIndex: cmd.part - 1 }),
      ...(cmd.dryRun && { dryRun: true }),
    },
  );
  const deleted = rows.filter((x) => x.status === "deleted").length;
  return {
    data: rows,
    lines: [
      rows.length
        ? cmd.dryRun
          ? `${rows.filter((x) => x.status === "would_delete").length} of ${rows.length} superseded copies would be deleted; nothing was deleted`
          : `${deleted} of ${rows.length} superseded copies deleted`
        : "No superseded copies: no resend or late send replaced a message of this post here",
      ...rows.map((x) =>
        `${x.status.toUpperCase()}\tpart ${x.partIndex + 1}\t${x.serverKey ?? shortId(x.partnerId)}\tmessage ${x.messageId}\t${x.reason ?? ""}`.trimEnd(),
      ),
    ],
    code: rows.some((x) => x.status === "failed") ? 1 : 0,
  };
}

/** Sends a post's parts again to the named partners, through their current webhook. */
export async function resend(cmd: Resend, apiUrl: string): Promise<Answer> {
  const r = await resendBroadcast(sdk(apiUrl), cmd.id, cmd);
  const row = (word: string, x: (typeof r.sent)[number]) =>
    `${word}\tpart ${x.partIndex + 1}\t${x.partnerName ?? shortId(x.partnerId)}\t${x.serverKey ?? ""}\t${x.reason ?? ""}`.trimEnd();
  const lines = [
    ...r.willSend.map((x) => row("WOULD SEND", x)),
    ...r.sent.map((x) => row((x.status ?? "sent").toUpperCase(), x)),
    ...r.refused.map((x) =>
      row("REFUSED", { ...x, reason: "already sent and still editable: --force sends again" }),
    ),
  ];
  return {
    data: r,
    lines: lines.length
      ? lines
      : ["Nothing to resend: no send of this post matches (check the partner keys and the parts)"],
    code: r.exitCode,
  };
}
