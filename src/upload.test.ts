import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { resumableUpload } from "#/upload.ts";

const file = join(tmpdir(), `indrava-upload-${process.pid}.bin`);
writeFileSync(file, "0123456789");
afterAll(() => rmSync(file));

/** A stand-in for /media/uploads with 4-byte pieces; `drop` fails that many PATCHes after storing them. */
function server(drop = 0) {
  let stored = 0;
  const log: string[] = [];
  const handler = (async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname.replace("/media/uploads", "");
    const method = init.method ?? "GET";
    log.push(`${method} ${path}`);
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (method === "POST" && path === "") return json({ id: "u1", chunkBytes: 4, direct: false });
    if (method === "GET" && path === "/u1") return json({ offset: stored });
    if (method === "GET" && path.startsWith("/u1/part")) return json({}, 404);
    if (method === "PATCH") {
      stored += (init.body as Blob).size;
      if (drop-- > 0) throw new TypeError("fetch failed");
      return json({ offset: stored });
    }
    if (path === "/u1/complete") return json({ id: "m1" });
    return json({}, 404);
  }) as typeof fetch;
  return { fetch: handler, log, stored: () => stored };
}
const deps = { base: "http://api", bearer: async () => "k", pause: async () => {} };

test("a dropped piece is not sent again: it goes on from the server's offset", async () => {
  const s = server(1);
  expect(await resumableUpload(file, { ...deps, fetch: s.fetch })).toBe("m1");
  expect(s.stored()).toBe(10);
  expect(s.log.filter((l) => l.startsWith("PATCH"))).toHaveLength(3);
});

test("a rerun with the remembered upload id continues it", async () => {
  const s = server();
  let started = "";
  // the first run dies after one piece
  const dying = (async (url: string, init?: RequestInit) => {
    if (init?.method === "PATCH" && s.stored() >= 4) throw new Error("killed");
    return s.fetch(url, init);
  }) as typeof fetch;
  await expect(
    resumableUpload(file, {
      ...deps,
      fetch: dying,
      pause: async () => {
        throw new Error("killed");
      },
      started: (id) => (started = id),
    }),
  ).rejects.toThrow();
  expect(started).toBe("u1");
  expect(await resumableUpload(file, { ...deps, fetch: s.fetch, resume: started })).toBe("m1");
  expect(s.log.filter((l) => l === "POST ")).toHaveLength(1);
  expect(s.stored()).toBe(10);
});
