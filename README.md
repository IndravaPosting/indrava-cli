# @indrava/cli

[![npm](https://img.shields.io/npm/v/@indrava/cli)](https://www.npmjs.com/package/@indrava/cli)
[![CI](https://github.com/IndravaPosting/indrava-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/IndravaPosting/indrava-cli/actions/workflows/ci.yml)

The command line of Indrava, a social media scheduler. A thin client of the REST API: every
operation is a command.

```sh
npm install -g @indrava/cli      # or: npx @indrava/cli <command>
export INDRAVA_API_KEY=<a key from the Developers screen>   # or: indrava login

indrava whoami --json                                   # workspace, scopes, plan
indrava posts create --text "Hello" --channel <id>      # a draft
indrava posts publish --data @post.json --wait          # the body from a file; exit 0 once out
                                                        # (an "action" in the file must match the command)
indrava posts watch <id>                                # a line per channel status until done
indrava posts import posts.csv --dry-run                # check a CSV before creating anything
indrava usage                                           # plan limits and API requests per day

indrava webhooks create --name CRM --url https://example.com/hook --events '["post.published"]'
indrava webhooks list
indrava webhooks test <id>
indrava webhooks deliveries <id> --status failed
indrava webhooks redeliver <id> <delivery-id>
indrava webhooks rotate-secret <id>
```

`indrava commands` lists every command; `indrava help` prints the usage, `indrava <command> --help`
the usage of one. The npm package needs Node 20 or newer; this source runs on Node 26. The API
is https://api.indrava.net unless `--api-url` or `$INDRAVA_API_URL` says otherwise. The sign-in
is kept in `$XDG_CONFIG_HOME/indrava/cli.json` (`~/.config/indrava/cli.json`; `%APPDATA%\indrava`
on Windows), its secrets in the OS keychain where there is one.
Without `posts:publish` a key only saves drafts.

## Release

`node scripts/pack.mjs [out-dir]` bundles `src`
with esbuild (`npx -y esbuild@0.25.12`, no dependency) into `dist/main.js` for Node 20, writes
the publish `package.json` (MIT, `bin` `dist/main.js`) and runs `npm pack`; it prints the
tarball's path and fails if `dist/main.js` is not in it. `INDRAVA_CLI=<unpacked>/package/dist/main.js
npm test` runs the end-to-end test against the bundle. Publish that
tarball with `npm publish <file>.tgz`. This repository mirrors `apps/cli` of the Indrava monorepo,
where changes are made; `src/operations.ts` is generated there from the API.
