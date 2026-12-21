// indrava codes pattern | servers set-code | groups set-code: argv and files here, the work in the SDK.
import { readFileSync } from "node:fs";
import {
  type CodesAnswer,
  parseServerCodes,
  postCodesTable,
  setGroupCode,
  setServerCode,
  setServerCodes,
  tryPattern,
} from "@indrava/sdk";
import type { CodesTool } from "#/codes-args.ts";
import { sdk } from "#/session.ts";

export async function codesTool(cmd: CodesTool, apiUrl: string): Promise<CodesAnswer> {
  const client = sdk(apiUrl);
  switch (cmd.verb) {
    case "post-table":
      return postCodesTable(client, cmd.target);
    case "server-codes":
      return setServerCodes(client, {
        ...(cmd.from
          ? { from: cmd.from }
          : { codes: parseServerCodes(readFileSync(cmd.csv as string, "utf8"), cmd.csv) }),
        group: cmd.group,
        dryRun: cmd.dryRun || !cmd.yes,
        onlyMissing: cmd.onlyMissing,
        set: cmd.set,
      });
    case "server-code":
      return setServerCode(client, cmd.target, cmd.code ?? null);
    case "group-code":
      return setGroupCode(client, cmd.target, cmd.code ?? null);
    case "pattern":
      return tryPattern(client, cmd.target, cmd);
  }
}
