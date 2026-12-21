// indrava codes programs list|get|set|delete, and codes provider-test: the saved code programs and
// the one call that shows what a provider is sent.
import { readFileSync } from "node:fs";
import { deleteProgram, getProgram, listPrograms, providerTest, saveProgram } from "@indrava/sdk";
import { parse } from "yaml";
import { UsageError } from "#/args-error.ts";
import { groupFor } from "#/broadcast.ts";
import type { CodesPrograms } from "#/codes-programs-args.ts";
import { load } from "#/manifest.ts";
import { sdk } from "#/session.ts";

export async function codesPrograms(cmd: CodesPrograms, apiUrl: string) {
  const client = sdk(apiUrl);
  const name = cmd.target ?? "";
  switch (cmd.verb) {
    case "list":
      return listPrograms(client);
    case "get":
      return getProgram(client, name);
    case "set": {
      let body: unknown;
      try {
        body = parse(readFileSync(cmd.file as string, "utf8"));
      } catch (e) {
        throw new UsageError(`${cmd.file}: ${(e as Error).message}`);
      }
      return saveProgram(client, name, body, cmd.file);
    }
    case "delete":
      return deleteProgram(client, name);
    case "provider-test": {
      const m = load(cmd.file as string, (p) => readFileSync(p, "utf8"));
      if (!m.codes) throw new UsageError(`${cmd.file} has no codes`);
      const group = groupFor(m, await client.broadcasts.groups.list(), true);
      return providerTest(client, {
        provider: cmd.target,
        codes: m.codes,
        groupId: group.id,
        fileName: m.name,
        ...(cmd.server && { serverKey: cmd.server }),
      });
    }
  }
}
