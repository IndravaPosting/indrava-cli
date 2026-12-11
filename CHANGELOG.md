# Changelog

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
