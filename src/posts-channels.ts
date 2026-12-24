// `indrava posts add-channel|remove-channel|backfill|retry-left-out` (see posts-channels-args.ts).
import { hasOffset, resolveAt, showAt } from "@indrava/sdk";
import { UsageError } from "#/args-error.ts";
import type { PostsChannels } from "#/posts-channels-args.ts";
import { api, sdk } from "#/session.ts";

type Refused = { channelId: string; reason: string; code?: string };
type Added = {
  /** `at`: a backfill that waits for that time */
  added: { channelId: string; targetId: string | null; already?: boolean; at?: string }[];
  refused: Refused[];
  preview?: { channelId: string; parts: { text: string }[]; problems: { message: string }[] }[];
};
type Answer = { data: unknown; lines: string[]; code?: number };

const refusedLine = (r: Refused) =>
  `REFUSED\t${r.channelId}\t${r.reason}${r.code ? ` (${r.code})` : ""}`;
/** What a dry run would send on each channel, part by part, then its problems. */
const previewLines = (preview: Added["preview"] = []) =>
  preview.flatMap((p) => [
    ...p.parts.map((part, i) => `${p.channelId}\tpart ${i + 1}\t${JSON.stringify(part.text)}`),
    ...p.problems.map((x) => `${p.channelId}\tproblem\t${x.message}`),
  ]);

export async function postsChannels(cmd: PostsChannels, apiUrl: string): Promise<Answer> {
  const post = `/posts/${encodeURIComponent(cmd.id)}`;
  if (cmd.verb === "retry-left-out") {
    const r = await api<{ joined: string[]; stillBlocked: Refused[]; preview?: Added["preview"] }>(
      apiUrl,
      "POST",
      `${post}/retry-left-out`,
      { dryRun: cmd.dryRun },
    );
    const lines = [
      ...r.joined.map((id) => `${cmd.dryRun ? "WOULD JOIN" : "JOINED"}\t${id}`),
      ...r.stillBlocked.map(refusedLine),
      ...previewLines(r.preview),
    ];
    return { data: r, lines: lines.length ? lines : ["Nothing was left out of this post"] };
  }
  const channelIds = await sdk(apiUrl).resolveChannels(cmd.channels);
  if (cmd.verb === "remove-channel") {
    // one at a time: the route takes a channel's id in the target's place
    for (const id of channelIds)
      await api(
        apiUrl,
        "DELETE",
        `${post}/targets/${encodeURIComponent(id)}`,
        cmd.dryRun ? { dryRun: true } : undefined,
      );
    const word = cmd.dryRun ? "WOULD REMOVE" : "REMOVED";
    return {
      data: { ...(cmd.dryRun && { dryRun: true }), removed: channelIds },
      lines: channelIds.map((id) => `${word}\t${id}`),
    };
  }
  // a time without an offset is the workspace's wall clock
  const zone =
    cmd.at && !hasOffset(cmd.at)
      ? await api<{ timezone?: string }>(apiUrl, "GET", "/me").then((m) => m.timezone || "UTC")
      : "UTC";
  let at: string | undefined;
  try {
    at = cmd.at && resolveAt({ at: cmd.at }, zone);
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  const r = await api<Added>(apiUrl, "POST", `${post}/targets`, {
    channelIds,
    dryRun: cmd.dryRun,
    allowDuplicate: cmd.allowDuplicate,
    ...(cmd.verb === "backfill" && { at: at ?? "now" }),
  });
  const word = (a: Added["added"][number]) => {
    const [there, would, did] = a.at
      ? ["ALREADY WAITING", "WOULD WAIT", "WAITING"]
      : ["ALREADY THERE", "WOULD ADD", "ADDED"];
    const time = a.at ? `\t${showAt(a.at, zone)}` : "";
    return `${a.already ? there : cmd.dryRun ? would : did}\t${a.channelId}${time}`;
  };
  return {
    data: r,
    lines: [...r.added.map(word), ...r.refused.map(refusedLine), ...previewLines(r.preview)],
    // a script must hear that a channel did not join
    ...(r.refused.length && { code: 1 }),
  };
}
