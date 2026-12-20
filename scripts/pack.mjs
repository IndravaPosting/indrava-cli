#!/usr/bin/env node
// Builds the npm package: src bundled into dist/main.js for Node 20+, then `npm pack`.
// Usage: node scripts/pack.mjs [out-dir]   (prints the tarball's path)
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const out = resolve(process.argv[2] ?? root);
const own = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const tmp = mkdtempSync(join(tmpdir(), "indrava-cli-"));
try {
  // the `#/` imports need the package.json `imports` map; plain relative paths need nothing
  const src = join(tmp, "src");
  cpSync(join(root, "src"), src, { recursive: true, filter: (f) => !f.endsWith(".test.ts") });
  for (const f of readdirSync(src)) {
    const file = join(src, f);
    writeFileSync(file, readFileSync(file, "utf8").replaceAll(/(from |import )"#\//g, '$1"./'));
  }
  const pkg = join(tmp, "package");
  const main = join(pkg, "dist", "main.js");
  execFileSync(
    "npx",
    [
      "-y",
      "esbuild@0.25.12",
      join(src, "main.ts"),
      "--bundle",
      "--platform=node",
      "--format=esm",
      "--target=node20",
      // yaml is CommonJS and asks for node's own modules with require()
      '--banner:js=import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);',
      `--outfile=${main}`,
    ],
    // the copy lives in a temp dir: dependencies (temporal-polyfill, yaml) resolve from ours
    { stdio: "inherit", env: { ...process.env, NODE_PATH: join(root, "node_modules") } },
  );
  if (!readFileSync(main, "utf8").startsWith("#!")) throw new Error("dist/main.js has no shebang");
  chmodSync(main, 0o755);
  for (const f of ["README.md", "SKILL.md", "LICENSE", "CHANGELOG.md"])
    cpSync(join(root, f), join(pkg, f));
  writeFileSync(
    join(pkg, "package.json"),
    `${JSON.stringify(
      {
        name: own.name,
        version: own.version,
        description: own.description,
        license: "MIT",
        keywords: own.keywords,
        homepage: "https://github.com/IndravaPosting/indrava-cli#readme",
        repository: { type: "git", url: "git+https://github.com/IndravaPosting/indrava-cli.git" },
        bugs: { url: "https://github.com/IndravaPosting/indrava-cli/issues" },
        type: "module",
        engines: { node: ">=20" },
        bin: { indrava: "dist/main.js" },
        files: ["dist", "README.md", "SKILL.md", "LICENSE", "CHANGELOG.md"],
      },
      null,
      2,
    )}\n`,
  );
  const [packed] = JSON.parse(
    execFileSync("npm", ["pack", "--json", "--pack-destination", out], {
      cwd: pkg,
      encoding: "utf8",
    }),
  );
  if (!packed.files.some((f) => f.path === "dist/main.js"))
    throw new Error("dist/main.js is missing from the tarball");
  const tarball = join(out, packed.filename);
  if (!existsSync(tarball)) throw new Error(`npm pack wrote no ${tarball}`);
  console.log(tarball);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
