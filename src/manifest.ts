// A broadcast file is read by the SDK; this is the part that touches the machine: files, YAML, paths.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, extname, isAbsolute, resolve } from "node:path";
import { type FileHost, loadBroadcastFile, type Manifest } from "@indrava/sdk";
import { parse, stringify } from "yaml";

export const host: FileHost = {
  read: (path) => readFileSync(path, "utf8"),
  parse,
  stringify: (value) => stringify(value, { lineWidth: 0 }),
  resolve,
  dirname,
  isAbsolute,
  extname,
  home: homedir(),
};

/** Reads and checks a manifest. `given` (--var) wins over the file's `vars`. */
export const load = (
  file: string,
  read: (path: string) => string,
  given: Record<string, string> = {},
): Manifest => loadBroadcastFile({ ...host, read }, file, given);
