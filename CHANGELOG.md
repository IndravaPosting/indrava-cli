# Changelog

Dates are UTC, the day the version reached npm.

## 0.2.15 (2026-12-12)

- `posts import --dry-run` rows name the channels a set leaves out, with the reason code.

## 0.2.14 (2026-12-12)

- Runs on Node 20 and 22: `Temporal` is polyfilled when Node lacks it (fixes `Temporal is not defined` in `posts list --table`, `posts import --every/--dry-run` and `--at` local times).
- `indrava posts preview <id>` shows how each channel will show a saved post (GET /posts/{id}/preview).
- The package ships this CHANGELOG.
- `indrava help` says that a 429 waits for Retry-After and retries up to 5 times with the same Idempotency-Key.

## 0.2.13

- A top-level `text` in `posts import` and `posts schedule -f` bodies is the first part.

## 0.2.12 (2026-12-12)

- Waits and retries on 429 (Retry-After, same Idempotency-Key).
- `posts import` takes JSON/NDJSON bodies, `--every/--at/--start/--timezone` cadence, `--dry-run` rows with local and UTC time; CSV `video`/`cover`/`captions`/`copy.*` columns.
- `--at "2026-12-12 20:00" --timezone Zone` and `--at 20:00 --date …` local times; times printed local + UTC.
- `slots set --channel <set>` / `queue set-zone --channel <set>`; `--skip-blocked`.
- `posts list --table`, a summary line after `--wait`, `board free-slots` defaults to 5.

## 0.2.11 (2026-12-12)

- `indrava announcements list|add|update|remove|test|render|emoji-pack`: Slack/Discord post announcement cards from the CLI (needs a key with settings:write). `test --dry-run` and `render` print the exact payload and files without sending.

## 0.2.10 (2026-12-11)

- `--wait --json` / `posts watch --json`: stdout is one final JSON object; each status change goes to stderr as NDJSON.

## 0.2.9 (2026-12-11)

- Sends `includeBroadcast: true` when you named the channels yourself (ids, words or `all+broadcast`); the API now refuses partner broadcast channels by id without it. `all` alone never reaches them.

## 0.2.8 (2026-12-11)

- Reads, dry runs and validate are retried on 502, 503 and 504 (0.5 s, 1 s, 2 s, 4 s); sends that publish are never retried.

## 0.2.7 (2026-12-11)

- `all` leaves out partner broadcast channels; `all+broadcast` includes them.
- Asks before sending to more than 5 channels or to `all` (`--yes` skips; no terminal and no `--yes` refuses with the list).
- `indrava channels connect <provider>`: the sign-in link, the fields a platform needs, or `--invite` for a one-platform link.
- Channels are shown as `platform @handle`; `channels list` has a `handle` column.

## 0.2.6 (2026-12-11)

- `indrava doctor`, `--version`/`-v`, version and API address on every error.
- Validation issues printed as `path: message` (kept whole in `--json`); a 404 shows the full URL.
- `channels list` with headers, `--fields`, `--json`.
- Preview and `--wait` print what each `--channel` word resolved to; precedence documented.
- `--print-body`, `--text-only`, `indrava setup links`.
- `posts preview` reads the API's per-channel `channels[]` answer.

## 0.2.5 (2026-12-11)

- Fix: `INDRAVA_API_URL` (or `--api-url`) ending in `/api/v1` works again, as it did up to 0.2.2. 0.2.3 and 0.2.4 are deprecated.

## 0.2.4 (2026-12-11)

- `--channel` takes an id, a platform, an @handle, a channel name, a channel set or `all`; ambiguous words exit 2 with the matches.
- Local file paths in `--media` and `--data` (`media: {video, cover, captions}`) upload resumably in 16 MB pieces and are cached by content hash; `media upload --cache`.
- `posts preview`: one row per channel with text, link, first comment and delay, cover and problems.
- `--wait --json` summary: each target's remoteUrl, first comment URL, TikTok inboxCaption and short links.
- `campaign` in `--data` fills each channel's UTM campaign.
- `links domain setup --write <file>`, platform aliases, and `links domain dns <host> --cloudflare-token`.

## 0.2.3 (2026-12-11)

- `indrava links domain setup <host> [--platform x]` prints the forwarding snippets for a short-link domain (subdomain or a path like example.com/go).

## 0.2.2 (2026-12-11)

- A dry run (`"dryRun": true` in `--data`) previews the file's own `action` with any `posts` command instead of being refused as a conflict.

## 0.2.1 (2026-12-11)

- `posts create|schedule|publish --data`: an `action` in the file that differs from the
  command exits 2 and names the command to use (`now` publish, `schedule` schedule, `draft`
  create, anything else `posts save`); it was silently overridden. `posts create` says on
  stderr that it saved a draft (nothing will publish).
- `--wait` / `posts watch`: a line only when a channel's status or pending reason changes; on
  timeout a summary line, e.g. `Timed out after 840 s: 7 published, 1 waiting (youtube: quota,
  retry 08:00Z)`; with `--json` the final object has `timedOut`, `summary` and `waiting`.

## 0.2.0 (2026-12-11)

- Merged into the official CLI (the Indrava monorepo's `apps/cli`, which this repository now
  mirrors); all commands kept. Adds per-command `--help`, `posts watch`, `--wait`,
  `--data`/`-f`, `--dry-run`, `--client`, `connect`, more aliases, keychain storage of the
  sign-in, the API address in network errors. No runtime dependency: the operation table is
  `src/operations.ts` instead of `@indrava/sdk`. Built with `scripts/pack.mjs` (esbuild bundle,
  Node 20 or newer).
- Every operation of the live API, 686, as commands (the unreleased `@indrava/sdk` 0.2.0
  build of this repository had the same 686).

## 0.1.0 (2026-12-09)

- Initial release: Command-line client for the Indrava API.
