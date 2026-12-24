// `indrava <command> --help`: the command's own usage lines, its API operations, its body
// fields with one example, then the options every command takes.
import { ALIASES, COMMANDS, kebab } from "#/args-tables.ts";
import { BODIES } from "#/operation-bodies.ts";
import { OPERATIONS } from "#/operations.ts";
import { USAGE } from "#/usage.ts";

/** The commands that compose a post: they take --text, --channel, --media and --wait. */
const COMPOSES = /^posts( (create|save|schedule|publish|preview|validate|retry|watch|import))?$/;

/** A command's words without its `<id>` words: `posts patch`. */
const wordsOf = (id: string) => id.split(".").map(kebab).join(" ");

/** One operation's body: a line per field, required ones first, then one example to copy. */
function bodyLines(c: (typeof COMMANDS)[number]): string[] {
  const body = BODIES[c.id];
  if (!body?.fields.length) return [];
  const fields = [...body.fields].sort((a, b) => b[2] - a[2]);
  const name = Math.max(...fields.map((f) => f[0].length));
  const type = Math.min(40, Math.max(...fields.map((f) => f[1].length)));
  return [
    "",
    `Body fields of ${c.command} (each is --<field-name> <value>; or the whole body as JSON: --data '<json>', --data @file, -f file):`,
    ...fields.map(([n, t, required, what]) =>
      `  ${n.padEnd(name)}  ${t.padEnd(type)}  ${required ? "required" : "        "}  ${what ?? ""}`.trimEnd(),
    ),
    ...(body.example === undefined
      ? []
      : ["", "Example:", `  indrava ${c.command} --data '${JSON.stringify(body.example)}'`]),
  ];
}

/**
 * Help for one command: its lines of the usage (with their continuation lines), the API
 * operations it names with their body fields, then the shared options. Undefined when nothing matches.
 */
export function helpFor(topic: string): string | undefined {
  const [head = "", options = ""] = USAGE.split("\n\n  --text, --channel");
  const lines = head.split("\n");
  const own: string[] = [];
  lines.forEach((line, i) => {
    if (!line.startsWith(`  ${topic}`)) return;
    own.push(line);
    for (let j = i + 1; lines[j]?.startsWith("                             "); j++)
      own.push(lines[j] as string);
  });
  // an alias (`analytics post`) shows the operation it stands for
  const matched = COMMANDS.filter(
    (c) => c.command === topic || c.command.startsWith(`${topic} `) || c.id === ALIASES[topic],
  );
  const ops = matched.map((c) => {
    const op = OPERATIONS[c.id];
    const query = op.query.length ? `  [${op.query.map((q) => `--${kebab(q)}`).join(" ")}]` : "";
    return `  ${c.command}  ${op.method} ${op.path}${query}\n      ${c.summary}`;
  });
  if (!own.length && !ops.length) return undefined;
  // the command that was asked for; a group (`channel-sets`) shows its few, else says where to look
  const exact = matched.filter((c) => wordsOf(c.id) === topic || c.id === ALIASES[topic]);
  const withBody = (exact.length ? exact : matched).filter((c) => BODIES[c.id]?.fields.length);
  const bodies =
    withBody.length <= 3
      ? withBody.flatMap(bodyLines)
      : ["", `Body fields and an example: indrava ${topic} <command> --help`];
  // the post options start the shared block; what follows --json goes with every command
  const general = options.indexOf("\n  --json ");
  return [
    `indrava ${topic}`,
    "",
    ...own,
    ...(ops.length ? ["", "API operations:", ...ops] : []),
    ...bodies,
    "",
    ...(COMPOSES.test(topic) ? [`  --text, --channel${options.slice(0, general)}`] : []),
    options.slice(general + 1),
  ].join("\n");
}
