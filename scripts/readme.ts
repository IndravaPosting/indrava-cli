// npm run readme: rewrites the command reference of README.md from the SDK's operation table.
import { readFileSync, writeFileSync } from "node:fs";
import { COMMANDS } from "../src/args.ts";

const groups = new Map<string, { command: string; summary: string }[]>();
for (const c of COMMANDS) {
  const area = c.id.split(".")[0] as string;
  groups.set(area, [...(groups.get(area) ?? []), c]);
}
const table = [...groups]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(
    ([area, rows]) =>
      `### ${area}\n\n| Command | What it does |\n| --- | --- |\n${rows
        .map((r) => `| \`indrava ${r.command}\` | ${r.summary.replaceAll("|", "\\|")} |`)
        .join("\n")}`,
  )
  .join("\n\n");
const file = new URL("../README.md", import.meta.url);
const text = readFileSync(file, "utf8");
const [head] = text.split("<!-- commands:start -->");
const [, tail] = text.split("<!-- commands:end -->");
writeFileSync(file, `${head}<!-- commands:start -->\n\n${table}\n\n<!-- commands:end -->${tail}`);
console.log(`${COMMANDS.length} commands written to README.md`);
