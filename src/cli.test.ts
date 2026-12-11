import { execFile } from "node:child_process";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test } from "vitest";

// the whole command against a local stand-in for the API; $INDRAVA_CLI runs the packed bundle
const bin = process.env.INDRAVA_CLI ?? new URL("main.ts", import.meta.url).pathname;
const run = promisify(execFile);
const seen: { method?: string; url?: string; auth?: string; body: string }[] = [];
const server = createServer(async (req: IncomingMessage, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
  res.setHeader("content-type", "application/json");
  if (req.url?.startsWith("/api/v1/posts") && req.method === "POST") res.end('{"id":"p1"}');
  else if (req.url?.startsWith("/api/v1/channels")) res.end('[{"id":"c1","name":"Main"}]');
  else {
    res.statusCode = 403;
    res.end('{"message":"bad key"}');
  }
});
let url = "";
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

type Out = { stdout: string; stderr: string; code?: number };
const cli = (args: string[]): Promise<Out> =>
  run("node", [bin, ...args], {
    env: { ...process.env, INDRAVA_API_URL: url, INDRAVA_API_KEY: "k_test" },
  }).catch((e) => e as Out);

test("channels list sends the bearer to the API and prints the rows", async () => {
  const out = await cli(["channels", "list", "--json"]);
  expect(JSON.parse(out.stdout)).toEqual([{ id: "c1", name: "Main" }]);
  expect(seen.at(-1)).toMatchObject({
    method: "GET",
    url: "/api/v1/channels",
    auth: "Bearer k_test",
  });
});

test("posts create saves a draft", async () => {
  const out = await cli(["posts", "create", "--text", "hi", "--channel", "c1", "--json"]);
  expect(JSON.parse(out.stdout)).toEqual({ id: "p1" });
  expect(JSON.parse(seen.at(-1)?.body ?? "{}")).toMatchObject({
    action: "draft",
    parts: [{ text: "hi" }],
    targets: [{ channelId: "c1" }],
  });
});

test("an API refusal exits 1, a missing argument exits 2", async () => {
  const refused = await cli(["usage"]);
  expect(refused.code).toBe(1);
  expect(refused.stderr).toContain("bad key");
  expect((await cli(["posts", "get"])).code).toBe(2);
});
