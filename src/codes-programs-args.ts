// argv of `indrava codes programs` and `codes provider-test`: apart from the commands so args.ts imports nothing that calls the API.
import { parseArgs } from "node:util";
import { UsageError } from "#/args-error.ts";

export type CodesPrograms = {
  name: "codes programs";
  verb: "list" | "get" | "set" | "delete" | "provider-test";
  /** the program's name, or the code source's name for provider-test */
  target?: string;
  file?: string;
  server?: string;
  json: boolean;
  apiUrl?: string;
};

export const isCodesPrograms = (argv: string[]) =>
  argv[0] === "codes" && (argv[1] === "programs" || argv[1] === "provider-test");

export function codesProgramsArgs(argv: string[]): CodesPrograms {
  const verb = argv[1] === "programs" ? argv[2] : "provider-test";
  let v: ReturnType<typeof read>;
  try {
    v = read(argv.slice(argv[1] === "programs" ? 3 : 2));
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  const [target, ...rest] = v.positionals;
  const need = {
    list: "indrava codes programs list",
    get: "indrava codes programs get <name>",
    set: "indrava codes programs set <name> -f program.json",
    delete: "indrava codes programs delete <name>",
    "provider-test": 'indrava codes provider-test "<code source>" -f file.json [--server <key>]',
  } as Record<string, string>;
  if (!verb || !need[verb])
    throw new UsageError(
      `Usage: indrava codes programs list|get|set|delete ... (or ${need["provider-test"]})`,
    );
  const wantsFile = verb === "set" || verb === "provider-test";
  if (rest.length || (verb !== "list") !== (target !== undefined) || wantsFile !== !!v.values.file)
    throw new UsageError(`Usage: ${need[verb]}`);
  const o = v.values;
  return {
    name: "codes programs",
    verb: verb as CodesPrograms["verb"],
    json: o.json,
    ...(target && { target }),
    ...(o.file && { file: o.file }),
    ...(o.server && { server: o.server }),
    ...(o["api-url"] && { apiUrl: o["api-url"] }),
  };
}

const read = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      file: { type: "string", short: "f" },
      server: { type: "string" },
      json: { type: "boolean", default: false },
      "api-url": { type: "string" },
    },
  });
