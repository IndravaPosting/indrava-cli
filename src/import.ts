// posts import: the parsing and the cadence live in the SDK; here only "is this cell a file on this disk".
import { existsSync, statSync } from "node:fs";
import { type Cadence, prepareCsv as prepare } from "@indrava/sdk";

const isFile = (v: string) => !!v && existsSync(v) && statSync(v).isFile();

/** The SDK's prepareCsv, with local files told apart by the disk. */
export const prepareCsv = (
  text: string,
  upload: (file: string) => Promise<string>,
  plan?: Cadence,
) => prepare(text, upload, plan, isFile);
