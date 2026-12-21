// `indrava broadcast unsend`: deletes a broadcast's sent messages from Discord.

import { UsageError } from "#/args-error.ts";
import { type Answer, ask } from "#/broadcast.ts";
import type { Unsend } from "#/broadcast-args.ts";
import { api } from "#/session.ts";

type Unsent = { partnerId: string; partIndex: number; status: string; reason?: string };
/** Deletes a broadcast's messages from Discord: all, some partners' or one part's. */
export async function unsend(cmd: Unsend, apiUrl: string): Promise<Answer> {
  const what = [
    cmd.part ? `part ${cmd.part}` : "every part",
    cmd.partners.length ? `from ${cmd.partners.join(", ")}` : "from every partner's server",
  ].join(" ");
  await ask(`This deletes ${what} of post ${cmd.id}. It cannot be undone.`, cmd.yes);
  const results = await api<Unsent[]>(
    apiUrl,
    "DELETE",
    `/broadcasts/posts/${encodeURIComponent(cmd.id)}`,
    {
      ...(cmd.partners.length && { partnerIds: cmd.partners }),
      ...(cmd.part && { partIndex: cmd.part - 1 }),
    },
  );
  if (!results.length)
    throw new UsageError(
      "Nothing was deleted: the post has no sent message that matches (check the partner keys and the part)",
    );
  const failed = results.filter((r) => r.status === "failed");
  return {
    data: results,
    lines: [
      `${results.filter((r) => r.status === "deleted").length} of ${results.length} messages deleted`,
      ...results
        .filter((r) => r.status !== "deleted")
        .map(
          (r) =>
            `${r.status.toUpperCase()}\tpart ${r.partIndex + 1}\t${r.partnerId}\t${r.reason ?? ""}`,
        ),
    ],
    code: failed.length ? 1 : 0,
  };
}
