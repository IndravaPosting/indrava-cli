---

name: indrava
description: Schedule, publish and inspect social media posts in an Indrava workspace with the `indrava` command line. Use when asked to draft, schedule, publish or list posts, upload media, list channels or read analytics in Indrava.
---

# Indrava command line

`indrava` is a thin client of the Indrava REST API. Every API operation is a command.

## Setup

Install with `npm install -g @indrava/cli` (Node 20 or newer), or run `npx @indrava/cli`.
Credentials come from the environment (preferred for agents):

    export INDRAVA_API_KEY=<an API key from the Developers screen>
    export INDRAVA_API_URL=https://api.indrava.net   # the default; set it for another server

Never print the key, and never write it into a file in the project. Without the variables,
`indrava login` signs in through the browser (`indrava login --key` reads a key from stdin).
`indrava whoami --json` shows the workspace, the key's scopes, the plan and the timezone:
run it first, and stop if a scope you need is missing.

## Rules

- Add `--json` to every command and read stdout; errors arrive as JSON on stderr.
- Exit codes: 0 ok, 1 the API refused or failed, 2 bad usage, 3 not signed in.
  With `--wait` / `posts watch`: 0 published, 1 failed, 2 timed out (the last line, or the
  JSON's `summary` and `waiting`, says what still waits and why).
- An `action` in `--data` must match the command (`create` draft, `schedule`, `publish` now,
  anything else `posts save`); a mismatch exits 2 and names the right command.
- A key without the `posts:publish` scope can only save drafts. Do not try to work around it.
- Publishing is visible to the public and cannot be undone here. Unless the person asked for
  a post to go out, save a draft (`posts create`) and say so.
- Times are ISO 8601 with an offset (`2026-03-09T14:30:00+01:00`).
- Pass `--idempotency-key <key>` on `posts create`, `posts schedule` and `posts publish`, so
  a retry returns the same post instead of making a second one.

## Common tasks

    indrava channels list --json                      # channel ids for --channel
    indrava media upload ./picture.png --json         # prints the id for --media
    indrava posts create   --text "..." --channel <id>                  # a draft
    indrava posts schedule --text "..." --channel <id> --at <ISO time>
    indrava posts schedule --text "..." --channel <id> --at "2026-12-12 20:00" --timezone America/New_York
    indrava posts schedule --text "..." --channel <id> --at 20:00 --date 2026-12-12   # workspace zone
    indrava posts reschedule <id> --at 20:00 --date 2026-12-13   # same --at forms
    indrava posts publish  --text "..." --channel <id>                  # goes out now
    indrava posts publish  --data @post.json --wait   # whole body from JSON; flags go over it
    indrava posts watch <id> --json   # stdout: one final JSON object; stderr: NDJSON per status change
    indrava posts submit <id>      # send a draft on: for approval where the workspace asks
    indrava posts enqueue <id>     # schedule a draft at the next free slot of each channel
    indrava posts enqueue <id> --skip-blocked   # channels that cannot publish come off the draft
    indrava slots set --channel crossly-shorts --at 20:00 --days daily --timezone America/New_York
    indrava queue set-zone --channel crossly-shorts --timezone Europe/London   # zone only
    indrava posts list --status scheduled --limit 20 --json
    indrava posts delete <id>
    indrava posts import posts.ndjson --every 1d --at 20:00 --start 2026-12-12 --timezone America/New_York --dry-run
    indrava posts import posts.csv --mode queue    # CSV, JSON array or NDJSON (schedule -f bodies)
    indrava analytics overview --from <ISO time> --to <ISO time> --json
    indrava announcements list --json              # Slack/Discord cards when a post is out
    indrava announcements add --type discord --url <webhook> --name socials --style '{"format":"components"}'
    indrava announcements render --id <id> --post-id <post> --json   # exact payload + files, sends nothing
    indrava announcements test --id <id> [--dry-run]                 # sample card (or its JSON)
    indrava announcements update <id> --style '{"sendWhen":"first"}' | remove <id>

    indrava broadcast plan -f x.yaml               # a partner broadcast in one file: check it first
    indrava broadcast preview -f x.yaml [--partner <key>] [--out p.html|p.png] [--mobile]
    indrava broadcast schema                       # card blocks: keyed by kind ({ text: ... }), never { type: ... }
    indrava broadcast send -f x.yaml --test        # test group only; then without --test, with --yes
    indrava broadcast diff|apply|edit|reply -f x.yaml <post-id>; indrava broadcast export <post-id>
    indrava posts unsend <id> [--partner <key>] [--part 2] --yes   # delete from Discord
    # a broadcast file with a top-level `codes:` mints a discount code per server before the send;
    # plan shows each server's code/window/problems (exit 0 clean, 2 problems, 1 could not plan; --json: the whole plan), send --again mints a new set, send --open opens the first message link
    indrava codes list --post <id> --table        # a post's codes, a server to a line
    indrava keys request-scope codes:manage       # ask for a scope the key lacks
    indrava codes pattern "{server.code}{season}{yy}" [--server <key>] [--at <date>]   # try a pattern (--partner <key> --file <name>: variables and a length verdict); `broadcast schema --codes` lists every `codes:` field
    indrava servers set-code --from "<rule>" [--only-missing] [--set key=CODE] --yes (or --csv f; --json) | indrava servers set-code <key> WOLVES | indrava groups set-code "<group>" VIP      # {server.code}, {group.code}
    indrava codes list [--post <id>] [--file <name>] [--group <name>] [--season <s>] [--state active] | get|revoke|extend <id> --ends "send + 7d"
    indrava codes leaderboard --by server|group|run|post|file|season | codes export --csv | codes seasons

Announcement commands need a key with `settings:write` (Developers → API keys); a 403 names
the missing scope.

`posts import <file>`: a JSON array or NDJSON of the bodies `posts schedule -f` takes (local media
paths uploaded; `copy`, `campaign`, `standard` per post), or a CSV (`indrava posts import --help`
lists its columns, including `video`, `cover`, `captions`, `copy.*`, `campaign`, `firstComment`,
`standard` as JSON). `--every 1d|12h --at 20:00 --start <date> --timezone <zone>` times the posts
without one in file order (DST-correct; the workspace's zone without `--timezone`); a JSON or
NDJSON post to more than 5 channels or `all` asks first, like `posts schedule` (`--yes` skips it); `--dry-run` prints local time, UTC, channels and problems
per post; `--batch-key` makes a retry safe. A failed post exits 1, the others still go.

`--wait` on `posts create|schedule|publish|save|retry` follows the post (`schedule` and
`create` only until it is accepted). A channel waiting in the platform's inbox counts as done
with a note; `--wait-inbox` keeps waiting; `--timeout 600` (seconds) by default.

`--text`, `--channel` and `--media` repeat: several `--text` make a thread, several
`--channel` cross-post, `--media` attaches files to the first part.

A channel set as `--channel` leaves out its channels that cannot take the post (paused with
`channels disable`, disconnected, a platform refusal such as `pinterest_trial_access`): stderr
says `Left out <channel>: <reason>`, `--json` has them in `skipped`. `--skip-blocked` does the
same for any post; in `--data`, `"skipBlocked": false` fails the post instead. A paused channel
named on its own fails the post (`channel_is_disabled`).

`--channel` takes `all` or the first match of: an id, a channel set's name, an exact `@handle`,
an exact channel name, a platform (`instagram`); an ambiguous word exits 2 listing the matches,
and preview/`--wait` print what each word became. `all` is every publishing channel (partner
broadcast channels left out); `all+broadcast` adds them. Publishing or scheduling to more than 5
channels, or to `all`, needs `--yes` when there is no terminal (else exit 2 with the list).
Connect an account: `indrava channels connect <provider>` (OAuth: prints the sign-in URL, give it
to the person; typed-field platforms: `--field key=value` per field it lists; `--invite` prints a
connect link instead). `--print-body` shows the exact JSON sent
(stderr; with `--dry-run` nothing is sent); `--text-only` previews without the media checks. `--media` takes ids or local
files (uploaded once, cached by content). In `--data`: `"channels": "all" | [words]`,
`"media": [files] | { "video", "cover", "captions" }`, `"campaign": "x"` (utm_campaign on
every channel). `indrava posts preview ...` (same options as publish) prints a row per channel:
text, link, first comment, cover, problems; nothing is saved. `--wait --json` ends with
`targets` (remoteUrl, firstCommentUrl, inboxCaption, shortLinks); for a TikTok inbox upload the
caption to paste is printed.

When something is off, run `indrava doctor` (API address and its source, key, workspace,
versions, hints). Errors list each validation issue as `path: message`; with `--json` they keep
`issues` and `data`. `indrava setup links --first-comment --delay 3 --shorten --utm-source
'{provider}' --utm-medium social` sets link defaults, then previews a sample post.

## Everything else

`indrava commands` lists every command with a one-line summary. A command is the
operation's name in words; values in the address come first, every other input is
`--name value` (repeat a flag for a list), and `--data` takes the whole input as JSON
(text, `@file`, or `-` for stdin):

    indrava media import-url --url https://example.com/a.png
    indrava feeds save --data @feed.json

`indrava help` prints the full usage.
