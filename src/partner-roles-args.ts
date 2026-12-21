// argv of `indrava partners roles ...`: a partner's named roles.
import { parseArgs } from "node:util";
import { UsageError } from "#/args-error.ts";

export type PartnerRoles = {
  name: "partners roles";
  verb: "list" | "set" | "remove" | "import" | "from-variable" | "check";
  partner?: string;
  role?: string;
  id?: string;
  variable?: string;
  file?: string;
  default?: boolean;
  mention?: "everyone" | "here";
  removeVariable?: boolean;
  label?: string;
  probe?: boolean;
  json: boolean;
  apiUrl?: string;
};

export const isPartnerRoles = (argv: string[]) => argv[0] === "partners" && argv[1] === "roles";

const USAGE = {
  list: "indrava partners roles <partner>",
  set: "indrava partners roles set <partner> <name> <id | --everyone | --here> [--default] [--label <text>]",
  remove: "indrava partners roles remove <partner> <name>",
  import: "indrava partners roles import -f roles.csv   (partner,name,id,default,label)",
  check: "indrava partners roles check [--partner <key>] [--probe]",
  "from-variable":
    "indrava partners roles from-variable <variable> --name <name> [--default] [--remove-variable]",
} as const;

export function partnerRolesArgs(argv: string[]): PartnerRoles {
  const verb = (
    argv[2] && Object.hasOwn(USAGE, argv[2] ?? "") ? argv[2] : "list"
  ) as PartnerRoles["verb"];
  let v: ReturnType<typeof read>;
  try {
    v = read(argv.slice(verb === "list" && argv[2] !== "list" ? 2 : 3));
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  const [a, b, c, ...rest] = v.positionals;
  const o = v.values;
  const ok =
    !rest.length &&
    (verb === "list"
      ? a !== undefined && !b
      : verb === "set"
        ? !!(a && b && (o.everyone || o.here ? !c && !(o.everyone && o.here) : c))
        : verb === "remove"
          ? !!(a && b && !c)
          : verb === "check"
            ? !a && !b
            : verb === "import"
              ? !a && !!o.file
              : !!(a && !b && o.name));
  if (!ok) throw new UsageError(`Usage: ${USAGE[verb]}`);
  return {
    name: "partners roles",
    verb,
    json: o.json,
    ...(verb === "from-variable"
      ? { variable: a, role: o.name }
      : { ...(a && { partner: a }), ...(b && { role: b }), ...(c && { id: c }) }),
    ...(o.file && { file: o.file }),
    ...((o.everyone || o.here) && { mention: o.everyone ? "everyone" : "here" }),
    ...(o.default && { default: true }),
    ...(o["remove-variable"] && { removeVariable: true }),
    ...(o.label && { label: o.label }),
    ...(o.partner && { partner: o.partner }),
    ...(o.probe && { probe: true }),
    ...(o["api-url"] && { apiUrl: o["api-url"] }),
  };
}

const read = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      file: { type: "string", short: "f" },
      name: { type: "string" },
      default: { type: "boolean", default: false },
      everyone: { type: "boolean", default: false },
      here: { type: "boolean", default: false },
      "remove-variable": { type: "boolean", default: false },
      label: { type: "string" },
      partner: { type: "string" },
      probe: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      "api-url": { type: "string" },
    },
  });
