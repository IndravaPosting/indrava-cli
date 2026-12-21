// indrava codes programs list|get|set|delete, and codes provider-test: the saved code programs and
// the one call that shows what a provider is sent.
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { UsageError } from "#/args-error.ts";
import { groupFor } from "#/broadcast.ts";
import type { CodesPrograms } from "#/codes-programs-args.ts";
import { load } from "#/manifest.ts";
import { api } from "#/session.ts";

type Step = {
  body?: unknown;
  answer?: unknown;
  error?: { code: string; message: string };
};
const show = (label: string, s: Step) => [
  `${label}\t${s.error ? `FAILED ${s.error.code}: ${s.error.message}` : "ok"}`,
  ...(s.body ? [`  body\t${JSON.stringify(s.body)}`] : []),
  ...(s.answer ? [`  answer\t${JSON.stringify(s.answer)}`] : []),
];

export async function codesPrograms(cmd: CodesPrograms, apiUrl: string) {
  const at = `/broadcasts/code-programs/${encodeURIComponent(cmd.target ?? "")}`;
  switch (cmd.verb) {
    case "list": {
      const rows = await api<{ name: string; program: { provider?: string } }[]>(
        apiUrl,
        "GET",
        "/broadcasts/code-programs",
      );
      return {
        data: rows,
        lines: rows.length
          ? rows.map((r) => `${r.name}\t${r.program.provider ?? ""}`)
          : ["No saved code programs"],
      };
    }
    case "get": {
      const r = await api<{ program: unknown }>(apiUrl, "GET", at);
      return { data: r, lines: [JSON.stringify(r.program, null, 2)] };
    }
    case "set": {
      let body: unknown;
      try {
        body = parse(readFileSync(cmd.file as string, "utf8"));
      } catch (e) {
        throw new UsageError(`${cmd.file}: ${(e as Error).message}`);
      }
      if (!body || typeof body !== "object" || Array.isArray(body))
        throw new UsageError(`${cmd.file} must hold one codes object`);
      // a whole broadcast file is welcome: its `codes` key is the program
      const codes = (body as { codes?: unknown }).codes ?? body;
      const r = await api(apiUrl, "PUT", at, codes);
      return { data: r, lines: [`Saved ${cmd.target}`] };
    }
    case "delete":
      await api(apiUrl, "DELETE", at);
      return { data: { ok: true }, lines: [`Deleted ${cmd.target}`] };
    case "provider-test": {
      const m = load(cmd.file as string, (p) => readFileSync(p, "utf8"));
      if (!m.codes) throw new UsageError(`${cmd.file} has no codes`);
      const group = groupFor(m, await api(apiUrl, "GET", "/broadcasts/groups"), true);
      const r = await api<{ serverKey: string | null; mint: Step; deactivate?: Step }>(
        apiUrl,
        "POST",
        "/broadcasts/codes/provider-test",
        {
          provider: cmd.target,
          codes: m.codes,
          groupId: group.id,
          fileName: m.name,
          ...(cmd.server && { serverKey: cmd.server }),
        },
      );
      return {
        data: r,
        lines: [
          `server\t${r.serverKey ?? "(run)"}\t(a test code; nothing is stored)`,
          ...show("mint", r.mint),
          ...(r.deactivate ? show("deactivate", r.deactivate) : []),
        ],
        ...(r.mint.error || r.deactivate?.error ? { code: 1 } : {}),
      };
    }
  }
}
