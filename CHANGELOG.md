# Changelog

## 0.2.3

- `indrava links domain setup <host> [--platform x]` prints the forwarding snippets for a short-link domain (subdomain or a path like example.com/go).

## 0.2.2

- A dry run (`"dryRun": true` in `--data`) previews the file's own `action` with any `posts` command instead of being refused as a conflict.

## 0.2.1

- `posts create|schedule|publish --data`: an `action` in the file that differs from the
  command exits 2 and names the command to use (`now` publish, `schedule` schedule, `draft`
  create, anything else `posts save`); it was silently overridden. `posts create` says on
  stderr that it saved a draft (nothing will publish).
- `--wait` / `posts watch`: a line only when a channel's status or pending reason changes; on
  timeout a summary line, e.g. `Timed out after 840 s: 7 published, 1 waiting (youtube: quota,
  retry 08:00Z)`; with `--json` the final object has `timedOut`, `summary` and `waiting`.

## 0.2.0

- Merged into the official CLI (the Indrava monorepo's `apps/cli`, which this repository now
  mirrors); all commands kept. Adds per-command `--help`, `posts watch`, `--wait`,
  `--data`/`-f`, `--dry-run`, `--client`, `connect`, more aliases, keychain storage of the
  sign-in, the API address in network errors. No runtime dependency: the operation table is
  `src/operations.ts` instead of `@indrava/sdk`. Built with `scripts/pack.mjs` (esbuild bundle,
  Node 20 or newer).
- Every operation of the live API, 686, as commands (the unreleased `@indrava/sdk` 0.2.0
  build of this repository had the same 686).

## 0.1.0

- Initial release: Command-line client for the Indrava API.
