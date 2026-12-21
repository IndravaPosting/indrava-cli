import { createHash } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";

export const sha256 = (file: string) =>
  new Promise<string>((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file)
      .on("data", (d) => hash.update(d))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });

/** A local file the post body names (a path that exists), as `prepare` asks. */
export const isFile = (v: unknown): v is string =>
  typeof v === "string" && existsSync(v) && statSync(v).isFile();
