// indrava partners roles: thin; the work is in the SDK (packages/sdk/src/partner-roles.ts).
import { readFileSync } from "node:fs";
import {
  importRoles,
  listRoles,
  removeRole,
  rolesFromVariable,
  setRole,
  verifyRoles,
} from "@indrava/sdk";
import { UsageError } from "#/args-error.ts";
import type { PartnerRoles } from "#/partner-roles-args.ts";
import { sdk } from "#/session.ts";

export async function partnerRoles(cmd: PartnerRoles, apiUrl: string) {
  const client = sdk(apiUrl);
  const [partner, role, id] = [cmd.partner ?? "", cmd.role ?? "", cmd.id ?? ""];
  switch (cmd.verb) {
    case "check": {
      const all = await client.request<{ id: string; key?: string; name: string }[]>(
        "GET",
        "/broadcasts/partners",
      );
      const want = cmd.partner?.toLowerCase();
      const hit = all.filter(
        (p) =>
          !want ||
          [p.id, p.key, p.name].some((x) => x?.toLowerCase() === want) ||
          // the short id tables print
          (/^[0-9a-f]{8}[0-9a-f-]*$/.test(want) && p.id.startsWith(want)),
      );
      if (!hit.length) throw new UsageError(`No partner matches "${cmd.partner}"`);
      const ids = hit.map((p) => p.id);
      const rows = await verifyRoles(client, ids, { probe: cmd.probe });
      return {
        data: rows,
        lines: rows.flatMap((p) =>
          p.roles.map((r) =>
            [
              p.name,
              r.name,
              r.id ?? "",
              r.discordName ? `@${r.discordName}` : "",
              r.status,
              r.why ?? "",
            ].join("\t"),
          ),
        ),
      };
    }
    case "list":
      return listRoles(client, partner);
    case "set":
      return setRole(client, partner, role, cmd.mention ? { mention: cmd.mention } : id, {
        ...(cmd.default && { default: true }),
        ...(cmd.label && { label: cmd.label }),
      });
    case "remove":
      return removeRole(client, partner, role);
    case "import": {
      try {
        return await importRoles(client, readFileSync(cmd.file as string, "utf8"));
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT")
          throw new UsageError(`${cmd.file}: no such file`);
        throw e;
      }
    }
    case "from-variable":
      return rolesFromVariable(client, cmd.variable as string, role, {
        default: cmd.default,
        removeVariable: cmd.removeVariable,
      });
  }
}
