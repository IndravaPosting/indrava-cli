// `indrava broadcast timeline|stage|stages reopen`: a sent broadcast's end, its named stages
// (ended, winners), running one with each server's data, and reopening. The calls are the SDK's.
import { readFileSync } from "node:fs";
import {
  getTimeline,
  moveTimeline,
  reopenStages,
  runStage,
  STAGE_WAIT_MAX,
  setTimeline,
  stageData,
  stageLines,
  stagePending,
  timelineBody,
  timelineLines,
  waitForStage,
} from "@indrava/sdk";
import { parse } from "yaml";
import { UsageError } from "#/args-error.ts";
import type { Stages } from "#/broadcast-stages-args.ts";
import { sdk } from "#/session.ts";

/** A yaml or json file as a value (JSON is YAML). */
function file(path: string): unknown {
  try {
    return parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new UsageError(`${path} cannot be read: ${(e as Error).message}`);
  }
}

export async function stages(c: Stages, apiUrl: string) {
  const client = sdk(apiUrl);
  const dry = c.dryRun ? ["DRY RUN\tnothing was saved or sent"] : [];
  if (c.verb === "stage") {
    const body = { ...(c.file ? stageData(file(c.file)) : {}) };
    if (c.noWinner !== undefined) body.noWinner = c.noWinner;
    const ran = await runStage(client, c.post, c.stage as string, { ...body, dryRun: c.dryRun });
    // a terminal waits for Discord; a script asks for it (--wait) or reads the timeline itself
    const seconds = c.dryRun || c.wait === false ? 0 : (c.wait ?? (process.stdout.isTTY ? 60 : 0));
    const waited =
      seconds && stagePending(ran)
        ? await waitForStage(client, c.post, c.stage as string, {
            seconds: Math.min(seconds, STAGE_WAIT_MAX),
          })
        : undefined;
    const data = waited
      ? {
          ...ran,
          edits: waited.editRows as Record<string, unknown>[],
          servers: waited.servers,
          counts: waited.counts,
          overall: waited.overall,
          summary: waited.summary,
          ...(waited.timedOut && { timedOut: true }),
        }
      : ran;
    const head = data.alreadyRan
      ? `already ran: nothing was sent again; ${data.summary}`
      : data.summary;
    return {
      data,
      lines: [
        ...dry,
        `STAGE\t${data.stage}\t${data.overall ?? ""}\t${head}`,
        ...data.edits.map((e) => `  EDIT\t${e.mark ?? e.index}\t${e.status}`),
        // waited: the line above counts the servers that are done, these are the others
        ...stageLines(seconds ? data.servers.filter((s) => s.status !== "done") : data.servers),
        ...(waited?.timedOut
          ? [
              `STILL SENDING\tnot every server answered in ${seconds}s: \`indrava broadcast timeline ${c.post}\` shows how it ends`,
            ]
          : []),
      ],
      // a failed stage is worth a non-zero exit to a script
      ...((data.overall === "failed" || data.servers.some((s) => s.status === "failed")) && {
        code: 1,
      }),
    };
  }
  if (c.verb === "reopen") {
    const data = await reopenStages(client, c.post, c.ends as string, c.dryRun);
    return {
      data,
      lines: [
        ...dry,
        `REOPENED\t${data.cancelled} pending edits cancelled\t${data.repliesKept.length} replies kept`,
        ...timelineLines(data),
      ],
    };
  }
  const data = c.file
    ? await setTimeline(client, c.post, { ...timelineBody(file(c.file)), dryRun: c.dryRun })
    : c.ends !== undefined
      ? await moveTimeline(client, c.post, c.ends, c.dryRun)
      : await getTimeline(client, c.post);
  return { data, lines: [...dry, ...timelineLines(data)] };
}
