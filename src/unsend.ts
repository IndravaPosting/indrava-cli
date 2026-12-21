// `indrava posts unsend`: deletes a broadcast's sent messages from Discord.
import { unsendBroadcast } from "@indrava/sdk";
import { type Answer, ask } from "#/broadcast.ts";
import type { Unsend } from "#/broadcast-args.ts";
import { sdk } from "#/session.ts";

/** Deletes a broadcast's messages from Discord: all, some partners' or one part's. */
export async function unsend(cmd: Unsend, apiUrl: string): Promise<Answer> {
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
            `${x.status.toUpperCase()}\tpart ${x.partIndex + 1}\t${x.partnerId}\t${x.reason ?? ""}`,
        ),
    ],
    code: r.exitCode,
  };
}
