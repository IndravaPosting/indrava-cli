import { execFile } from "node:child_process";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

// each test starts the real CLI as a process: on a build box running every check at once that
// takes seconds, not the default 5
vi.setConfig({ testTimeout: 30_000 });

// the whole command against a local stand-in for the API; $INDRAVA_CLI runs the packed bundle
const bin = process.env.INDRAVA_CLI ?? new URL("main.ts", import.meta.url).pathname;
const run = promisify(execFile);
let flaky = 0;
const seen: { method?: string; url?: string; auth?: string; body: string }[] = [];
const server = createServer(async (req: IncomingMessage, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
  res.setHeader("content-type", "application/json");
  const send = (status: number, body: unknown) => {
    res.statusCode = status;
    res.end(JSON.stringify(body));
  };
  const sent = body ? JSON.parse(body) : {};
  if (req.url === "/api/v1/posts" && req.method === "POST")
    send(
      200,
      sent.dryRun
        ? { channels: [{ channelId: "c1", text: "B", links: [{ short: "s.io/l/1" }], errors: [] }] }
        : { id: "p1" },
    );
  else if (req.url === "/api/v1/posts" && req.method === "PATCH")
    send(200, {
      matched: 1,
      changed: [
        {
          id: "p2",
          answer: {
            before: [{ channelId: "c1", parts: ["B", "Go → a.io/"] }],
            channels: [
              { channelId: "c1", name: "Main", parts: [{ text: "B" }, { text: "Go → a.io/s" }] },
            ],
          },
        },
      ],
      failed: [],
    });
  else if (req.url === "/api/v1/posts/p1")
    send(200, {
      id: "p1",
      status: "published",
      targets: [{ channelId: "c1", status: "published", remoteUrl: "https://x/1", published: [] }],
    });
  else if (req.url === "/api/v1/channels/providers")
    send(200, [
      { id: "x", connect: "oauth", connectFields: [], oauthFields: [] },
      { id: "bluesky", connect: "fields", connectFields: [{ key: "handle", label: "Handle" }] },
    ]);
  else if (req.url === "/api/v1/channels/oauth/start")
    send(200, { url: "https://x.example/auth", connectionId: "cn1" });
  else if (req.url === "/api/v1/channels/templates")
    send(200, [{ channelId: "c1", source: "default" }]);
  else if (req.url?.startsWith("/api/v1/channels"))
    send(200, [{ id: "c1", name: "Main", provider: "x", handle: "main", status: "active" }]);
  else if (req.url === "/api/v1/sets") send(200, []);
  else if (req.url === "/api/v1/links/settings") send(200, { shorten: true, domains: [] });
  else if (req.url === "/api/v1/usage") send(403, { message: "bad key" });
  else if (req.url === "/api/v1/me" && flaky-- > 0) send(502, { message: "Bad Gateway" });
  else if (req.url === "/api/v1/me") send(200, { organizationId: "org_1" });
  else if (req.url === "/api/v1/clients")
    send(400, {
      message: "Input validation failed",
      data: { issues: [{ path: ["parts", 0, "text"], message: "required" }] },
    });
  else send(404, { message: "No such API path" });
});
let url = "";
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

type Out = { stdout: string; stderr: string; code?: number };
const cli = (args: string[], base = url): Promise<Out> =>
  run("node", [bin, ...args], {
    env: {
      ...process.env,
      INDRAVA_API_URL: base,
      INDRAVA_API_KEY: "k_test",
      INDRAVA_NO_UPDATE_CHECK: "1",
    },
  }).catch((e) => e as Out);

test("channels list sends the bearer to the API and prints the rows", async () => {
  const out = await cli(["channels", "list", "--json"]);
  // with each channel's sets and whether its template is its own
  expect(JSON.parse(out.stdout)[0]).toMatchObject({
    id: "c1",
    name: "Main",
    sets: [],
    template: "default",
  });
  expect(seen.findLast((s) => s.url === "/api/v1/channels")).toMatchObject({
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

test("channels list: a header row; --fields picks the columns", async () => {
  const out = await cli(["channels", "list"]);
  expect(out.stdout.split("\n").slice(0, 2)).toEqual([
    "id\tprovider\thandle\tname\tstatus\tclient\tsets\ttemplate",
    "c1\tx\tmain\tMain\tactive\t-\t-\tdefault",
  ]);
  const picked = await cli(["channels", "list", "--fields", "id,name", "--json"]);
  expect(JSON.parse(picked.stdout)).toEqual([{ id: "c1", name: "Main" }]);
});

test("an old-style base URL ending in /api/v1 still reaches the API", async () => {
  const out = await cli(["channels", "list", "--json"], `${url}/api/v1`);
  expect(out.code ?? 0).toBe(0);
  // the list also asks for sets and templates, after the channels
  expect(seen.map((r) => r.url)).toContain("/api/v1/channels");
});

test("a 404 names the URL; validation issues print as path: message; footer has the version", async () => {
  const missing = await cli(["links", "list"]);
  expect(missing.stderr).toContain(`No such API path: ${url}/api/v1/links`);
  expect(missing.stderr).toMatch(/indrava \d+\.\d+\.\d+ · http/);
  const invalid = await cli(["clients", "create", "--name", "x"]);
  expect(invalid.stderr).toContain("  parts.0.text: required");
  const json = await cli(["clients", "create", "--name", "x", "--json"]);
  expect(JSON.parse(json.stderr)).toMatchObject({
    status: 400,
    issues: [{ path: ["parts", 0, "text"], message: "required" }],
  });
});

test("--version prints the version", async () => {
  expect((await cli(["--version"])).stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
});

test("the short08 example previews with the body as written, channels resolved", async () => {
  const example = {
    copy: {
      headline: "H",
      body: "B",
      short: "S",
      title: "T",
      tags: ["reseller"],
      link: "https://crossly.net/",
      firstComment: "Start free → {link}",
    },
    channels: "all",
    campaign: "short08",
    standard: { firstCommentDelayMinutes: 3, firstCommentPin: true, links: { shorten: true } },
  };
  const out = await cli(["posts", "preview", "--data", JSON.stringify(example)]);
  expect(out.stderr).toBe("");
  expect(out.stdout).toContain('channel "all" → x @main (c1)');
  expect(out.stdout).toContain("x @main\tB\ts.io/l/1");
  const post = seen.find((s) => s.url === "/api/v1/posts" && JSON.parse(s.body).dryRun);
  expect(JSON.parse(post?.body ?? "{}")).toEqual({
    copy: example.copy,
    standard: example.standard,
    targets: [{ channelId: "c1", settings: { utm: { campaign: "short08" } } }],
    action: "now",
    dryRun: true,
  });
});

test("--print-body puts the body on stderr; with --dry-run nothing is sent", async () => {
  const before = seen.length;
  const out = await cli([
    "posts",
    "publish",
    "--text",
    "hi",
    "--channel",
    "Main",
    "--print-body",
    "--dry-run",
  ]);
  expect(JSON.parse(out.stderr)).toMatchObject({ targets: [{ channelId: "c1" }], action: "now" });
  expect(seen.slice(before).some((s) => s.method === "POST")).toBe(false);
});

test("setup links --first-comment applies the API's preset, keeping shortening as it is", async () => {
  const out = await cli([
    "setup",
    "links",
    "--first-comment",
    "--delay",
    "3",
    "--dry-run",
    "--json",
  ]);
  expect(JSON.parse(out.stdout).calls).toEqual([
    {
      method: "POST",
      path: "/links/presets/link-in-first-comment/apply",
      body: { channels: "all", delayMinutes: 3, shorten: true },
    },
  ]);
});

test("publishing to all without a terminal or --yes is refused with the list", async () => {
  const out = await cli(["posts", "publish", "--text", "hi", "--channel", "all"]);
  expect(out.code).toBe(2);
  expect(out.stderr).toContain("x @main (c1)");
  expect(
    seen.some(
      (r) =>
        r.url === "/api/v1/posts" &&
        r.method === "POST" &&
        !JSON.parse(r.body).dryRun &&
        JSON.parse(r.body).action === "now",
    ),
  ).toBe(false);
  const ok = await cli(["posts", "publish", "--text", "hi", "--channel", "all", "--yes"]);
  expect(ok.stdout.trim()).toBe("p1");
});

test("channels connect: OAuth prints the URL, typed fields list what is needed", async () => {
  const oauth = await cli(["channels", "connect", "x", "--no-open"]);
  expect(oauth.stdout.trim()).toBe("https://x.example/auth");
  expect(JSON.parse(seen.at(-1)?.body ?? "")).toEqual({ provider: "x", fields: {} });
  const fields = await cli(["channels", "connect", "bluesky"]);
  expect(fields.code).toBe(2);
  expect(fields.stderr).toContain("handle\tHandle");
});

test("a read that meets a 502 is retried", async () => {
  flaky = 1;
  const out = await cli(["whoami", "--json"]);
  expect(out.code ?? 0).toBe(0);
  expect(seen.filter((s) => s.url === "/api/v1/me").length).toBeGreaterThanOrEqual(2);
});

test("--wait --json: stdout is one JSON object, the status lines go to stderr", async () => {
  const out = await cli([
    "posts",
    "publish",
    "--data",
    '{"parts":[{"text":"hi"}],"channels":["c1"]}',
    "--wait",
    "--json",
    "--yes",
  ]);
  expect(JSON.parse(out.stdout)).toMatchObject({ id: "p1", exitCode: 0 });
});

test("posts import: NDJSON bodies go to POST /posts one by one, timed by --every in the zone", async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "indrava-import-"));
  const file = join(dir, "posts.ndjson");
  writeFileSync(
    file,
    [
      { text: "a", channels: ["Main"], campaign: "spring" },
      {
        parts: [{ text: "b" }],
        targets: [{ channelId: "c1" }],
        scheduledAt: "2027-05-01T10:00:00Z",
      },
      { copy: { headline: "c" }, channels: ["c1"] },
    ]
      .map((b) => JSON.stringify(b))
      .join("\n"),
  );
  const from = seen.length;
  const out = await cli([
    "posts",
    "import",
    file,
    "--every",
    "1d",
    "--at",
    "20:00",
    "--start",
    "2027-03-13",
    "--timezone",
    "America/New_York",
    "--batch-key",
    "b1",
    "--json",
  ]);
  rmSync(dir, { recursive: true });
  expect(out.code ?? 0).toBe(0);
  const posts = seen
    .slice(from)
    .filter((s) => s.url === "/api/v1/posts")
    .map((s) => JSON.parse(s.body));
  expect(posts.map((p) => [p.scheduledAt, p.action, p.idempotencyKey])).toEqual([
    ["2027-03-14T01:00:00Z", "schedule", "b1:1"],
    ["2027-05-01T10:00:00Z", "schedule", "b1:2"],
    ["2027-03-15T00:00:00Z", "schedule", "b1:3"],
  ]);
  expect(posts[0].targets[0].settings.utm).toEqual({ campaign: "spring" });
});

test("posts import: --every without --timezone reads the workspace zone; 'all' asks like schedule", async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "indrava-import-"));
  const file = join(dir, "posts.ndjson");
  writeFileSync(file, JSON.stringify({ text: "a", channels: "all" }));
  const args = ["posts", "import", file, "--every", "1d", "--at", "20:00", "--start", "2027-03-13"];
  const from = seen.length;
  const asked = await cli([...args, "--json"]);
  expect(asked.code).toBe(1);
  expect(asked.stdout + asked.stderr).toContain("add --yes");
  expect(seen.slice(from).some((s) => s.url === "/api/v1/me")).toBe(true);
  expect(seen.slice(from).some((s) => s.url === "/api/v1/posts")).toBe(false);
  const ok = await cli([...args, "--yes", "--json"]);
  rmSync(dir, { recursive: true });
  expect(ok.code ?? 0).toBe(0);
  // /me answers no zone here: UTC
  expect(JSON.parse(seen.at(-1)?.body ?? "{}").scheduledAt).toBe("2027-03-13T20:00:00Z");
});

test("posts patch with a filter is one PATCH /posts; --data is the patch; --dry-run shows before/after", async () => {
  const out = await cli([
    "posts",
    "patch",
    "--status",
    "scheduled",
    "--campaign",
    "short*",
    "--data",
    '{"copy":{"link":"https://a.io/s"}}',
    "--dry-run",
  ]);
  expect(seen.at(-1)).toMatchObject({ method: "PATCH", url: "/api/v1/posts" });
  expect(JSON.parse(seen.at(-1)?.body ?? "{}")).toEqual({
    patch: { copy: { link: "https://a.io/s" } },
    status: ["scheduled"],
    campaign: "short*",
    dryRun: true,
  });
  expect(out.stdout).toContain("post p2");
  expect(out.stdout).toContain("- [1] Go → a.io/");
  expect(out.stdout).toContain("+ [1] Go → a.io/s");
});
