import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

type Exec = (file: string, args: string[], input?: string) => string;
const run: Exec = (file, args, input) =>
  execFileSync(file, args, {
    encoding: "utf8",
    stdio: ["pipe", "pipe", "ignore"],
    ...(input !== undefined && { input }),
  });

/**
 * The OS keychain through its own command: `security` on macOS, `secret-tool` (libsecret) on
 * Linux. Every call answers null/false when there is none or it refuses: the caller falls back.
 */
export function keychain(platform = process.platform, exec: Exec = run) {
  const attempt = <T>(f: () => T, failed: T) => {
    try {
      return f();
    } catch {
      return failed;
    }
  };
  const SERVICE = "indrava-cli";
  if (platform === "darwin") {
    const get = (account: string) =>
      attempt(
        () =>
          exec("security", ["find-generic-password", "-s", SERVICE, "-a", account, "-w"]).trim(),
        null,
      );
    return {
      get,
      // `security -i` reads the command from stdin, so the secret never reaches argv (`ps`); hex
      // (-X) needs no quoting. Interactive mode exits 0 even when the command fails: read it back.
      set: (account: string, secret: string) =>
        attempt(() => {
          const quoted = `"${account.replace(/["\\]/g, "\\$&")}"`;
          const hex = Buffer.from(secret, "utf8").toString("hex");
          exec(
            "security",
            ["-i"],
            `add-generic-password -U -s ${SERVICE} -a ${quoted} -X ${hex}\n`,
          );
          return get(account) === secret;
        }, false),
      remove: (account: string) =>
        attempt(() => {
          exec("security", ["delete-generic-password", "-s", SERVICE, "-a", account]);
          return true;
        }, false),
    };
  }
  if (platform === "linux")
    return {
      get: (account: string) =>
        attempt(
          () =>
            exec("secret-tool", ["lookup", "service", SERVICE, "account", account]).trim() || null,
          null,
        ),
      // secret-tool reads the secret from stdin
      set: (account: string, secret: string) =>
        attempt(() => {
          exec(
            "secret-tool",
            ["store", "--label=Indrava CLI", "service", SERVICE, "account", account],
            secret,
          );
          return true;
        }, false),
      remove: (account: string) =>
        attempt(() => {
          exec("secret-tool", ["clear", "service", SERVICE, "account", account]);
          return true;
        }, false),
    };
  return { get: () => null, set: () => false, remove: () => false };
}

type Keychain = ReturnType<typeof keychain>;
type Stored = { apiUrl: string; [k: string]: unknown };

/**
 * The credential: in the keychain, with only the API address (and `keychain: true`) in `file`;
 * where there is no keychain, the whole credential in `file`, readable by the owner only.
 */
export function store(file: string, chain: Keychain = keychain(), warn = console.error) {
  const write = (data: object) => {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 });
    chmodSync(file, 0o600); // the mode above only applies when the file is new
  };
  return {
    load<T extends Stored>(): T | null {
      let pointer: Stored & { keychain?: boolean };
      try {
        pointer = JSON.parse(readFileSync(file, "utf8"));
      } catch {
        return null;
      }
      if (!pointer.keychain) return pointer as T;
      const secret = chain.get(pointer.apiUrl);
      return secret ? { ...JSON.parse(secret), apiUrl: pointer.apiUrl } : null;
    },
    save(credential: Stored) {
      if (chain.set(credential.apiUrl, JSON.stringify(credential)))
        return write({ apiUrl: credential.apiUrl, keychain: true });
      warn(`indrava: no OS keychain here; the credential is kept in ${file} (mode 0600)`);
      write(credential);
    },
    clear() {
      const apiUrl = this.load()?.apiUrl;
      if (apiUrl) chain.remove(apiUrl);
      rmSync(file, { force: true });
    },
  };
}
