import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { keychain, store } from "#/store.ts";

const dir = mkdtempSync(join(tmpdir(), "indrava-cli-"));
afterEach(() => rmSync(join(dir, "cli.json"), { force: true }));

test("with a keychain the file holds only the address", () => {
  const vault = new Map<string, string>();
  const chain = {
    get: (a: string) => vault.get(a) ?? null,
    set: (a: string, s: string) => vault.set(a, s).has(a),
    remove: (a: string) => vault.delete(a),
  };
  const s = store(join(dir, "cli.json"), chain);
  s.save({ apiUrl: "https://api", apiKey: "ak_1" });
  expect(JSON.parse(readFileSync(join(dir, "cli.json"), "utf8"))).toEqual({
    apiUrl: "https://api",
    keychain: true,
  });
  expect(s.load()).toEqual({ apiUrl: "https://api", apiKey: "ak_1" });
  s.clear();
  expect(vault.size).toBe(0);
  expect(s.load()).toBeNull();
});

test("without one the credential goes to a 0600 file, with a warning", () => {
  const warn = vi.fn();
  // a keychain command that is not installed
  const none = keychain("linux", () => {
    throw new Error("ENOENT");
  });
  const s = store(join(dir, "cli.json"), none, warn);
  s.save({ apiUrl: "https://api", apiKey: "ak_1" });
  expect(warn).toHaveBeenCalledOnce();
  expect(statSync(join(dir, "cli.json")).mode & 0o777).toBe(0o600);
  expect(s.load()).toEqual({ apiUrl: "https://api", apiKey: "ak_1" });
});

test("macOS reads and writes through security", () => {
  const exec = vi.fn((_f: string, args: string[]) =>
    args[0] === "find-generic-password" ? "secret\n" : "",
  );
  const chain = keychain("darwin", exec);
  expect(chain.set("https://api", "secret")).toBe(true);
  // the secret goes through stdin, hex-encoded, never in argv
  expect(exec).toHaveBeenCalledWith(
    "security",
    ["-i"],
    `add-generic-password -U -s indrava-cli -a "https://api" -X ${Buffer.from("secret").toString("hex")}\n`,
  );
  for (const [, args] of exec.mock.calls) expect(args.join(" ")).not.toContain("secret");
  expect(chain.get("https://api")).toBe("secret");
  // a write the keychain did not keep is a failure: the caller falls back to the file
  expect(keychain("darwin", () => "").set("https://api", "secret")).toBe(false);
});
