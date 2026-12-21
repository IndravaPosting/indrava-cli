// indrava partners roles: thin; the work is in the SDK (packages/sdk/src/partner-roles.ts).
import { readFileSync } from "node:fs";
import { importRoles, listRoles, removeRole, rolesFromVariable, setRole } from "@indrava/sdk";
import { UsageError } from "#/args-error.ts";
import type { PartnerRoles } from "#/partner-roles-args.ts";
import { sdk } from "#/session.ts";

export async function partnerRoles(cmd: PartnerRoles, apiUrl: string) {
  const client = sdk(apiUrl);
  const [partner, role, id] = [cmd.partner ?? "", cmd.role ?? "", cmd.id ?? ""];
  switch (cmd.verb) {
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
