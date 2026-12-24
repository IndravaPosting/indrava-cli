// `indrava broadcast edits list|get|update`: a sent broadcast's scheduled edits, how each ended
// per server, and changing one that has not run. Also the state lines `broadcast sends` prints.
import type { Edits } from "#/broadcast-edits-args.ts";
import { shortId } from "#/request-helpers.ts";
import { api } from "#/session.ts";

export type Summary = {
  done: number;
  skipped: { dead_webhook: number; message_gone: number; superseded: number };
  failed: number;
  retrying: number;
};
export type State = {
  sendId: string;
  partnerId: string;
  partIndex: number;
  serverKey?: string | null;
  state: string;
  code?: number;
  reason?: string;
};
type Edit = {
  id: string;
  postId: string;
  at: string;
  status: string;
  error: string | null;
  summary?: Summary;
  results?: State[];
  preview?: unknown[];
};

/** "32 done, 3 skipped (1 dead webhook, 1 message gone, 1 superseded)", then failed and retrying when any. */
export function summaryLine(s: Summary): string {
  const skips = [
    [s.skipped.dead_webhook, "dead webhook"],
    [s.skipped.message_gone, "message gone"],
    [s.skipped.superseded, "superseded"],
  ] as const;
  const skipped = skips.reduce((n, [x]) => n + x, 0);
  const named = skips.filter(([n]) => n).map(([n, word]) => `${n} ${word}`);
  return [
    `${s.done} done`,
    skipped ? `${skipped} skipped (${named.join(", ")})` : "",
    s.failed ? `${s.failed} failed` : "",
    s.retrying ? `${s.retrying} retrying` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** One line per message that is not simply done: its state, part, server (else partner) and why. */
export const stateLines = (results: State[], all = false): string[] =>
  results
    .filter((r) => all || r.state !== "done")
    .map((r) =>
      [
        `  ${r.state}`,
        `part ${r.partIndex + 1}`,
        r.serverKey ?? shortId(r.partnerId),
        r.code ? `Discord ${r.code}` : "",
        r.state === "done" ? "" : (r.reason ?? ""),
      ]
        .join("\t")
        .trimEnd(),
    );

const head = (e: Edit) =>
  [shortId(e.id), e.at, e.status, e.summary ? summaryLine(e.summary) : "", e.error ?? ""]
    .join("\t")
    .trimEnd();

export async function edits(
  cmd: Edits,
  apiUrl: string,
): Promise<{ data: unknown; lines: string[]; code?: number }> {
  const one = `/broadcasts/scheduled-edits/${encodeURIComponent(cmd.id)}`;
  if (cmd.verb === "list") {
    const rows = await api<Edit[]>(
      apiUrl,
      "GET",
      `/broadcasts/posts/${encodeURIComponent(cmd.id)}/scheduled-edits${cmd.all ? "?status=all" : ""}`,
    );
    return {
      data: rows,
      lines: rows.length
        ? rows.map(head)
        : [cmd.all ? "No scheduled edits" : "No scheduled edits still to run (--all: every one)"],
    };
  }
  if (cmd.verb === "get") {
    const e = await api<Edit>(apiUrl, "GET", one);
    return {
      data: e,
      lines: [head(e), ...stateLines(e.results ?? [], true)],
      code: e.status === "failed" ? 1 : 0,
    };
  }
  // the server checks the change as it checks a new edit; --dry-run saves nothing
  const e = await api<Edit>(apiUrl, "PATCH", one, {
    ...(cmd.at && { at: cmd.at }),
    ...cmd.change,
    ...(cmd.dryRun && { dryRun: true }),
  });
  return {
    data: e,
    lines: cmd.dryRun
      ? [
          `Would change edit ${e.id}: runs ${e.at}; ${e.preview?.length ?? 0} message(s) previewed (--json shows them). Nothing was saved`,
        ]
      : [`Changed edit ${e.id}: runs ${e.at}, ${e.status}`],
  };
}
