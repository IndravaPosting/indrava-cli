---

name: indrava
description: Schedule, publish and inspect social media posts in an Indrava workspace with the `indrava` command line. Use when asked to draft, schedule, publish or list posts, upload media, list channels or read analytics in Indrava.
---

# Indrava command line

`indrava` is a thin client of the Indrava REST API. Every API operation is a command.

## Setup

The command needs Node 20 or newer (`npm install -g @indrava/cli`, or `npx @indrava/cli`). Credentials come from the environment (preferred for agents):

    export INDRAVA_API_URL=https://api.indrava.net   # the default; set it only for another API
    export INDRAVA_API_KEY=<an API key from the Developers screen>

Never print the key, and never write it into a file in the project. Without the variables,
`indrava login` signs in through the browser (`indrava login --key` reads a key from stdin).
`indrava whoami --json` shows the workspace, the key's scopes, the plan and the timezone:
run it first, and stop if a scope you need is missing.

## Rules

- Add `--json` to every command and read stdout; errors arrive as JSON on stderr.
- Exit codes: 0 ok, 1 the API refused or failed, 2 bad usage, 3 not signed in.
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
    indrava posts publish  --text "..." --channel <id>                  # goes out now
    indrava posts submit <id>      # send a draft on: for approval where the workspace asks
    indrava posts enqueue <id>     # schedule a draft at the next free slot of each channel
    indrava posts list --status scheduled --limit 20 --json
    indrava posts delete <id>
    indrava analytics overview --from <ISO time> --to <ISO time> --json

`--text`, `--channel` and `--media` repeat: several `--text` make a thread, several
`--channel` cross-post, `--media` attaches files to the first part.

## Everything else

`indrava commands` lists every command with a one-line summary. A command is the
operation's name in words; values in the address come first, every other input is
`--name value` (repeat a flag for a list), and `--data` takes the whole input as JSON
(text, `@file`, or `-` for stdin):

    indrava media import-url --url https://example.com/a.png
    indrava feeds save --data @feed.json

`indrava help` prints the full usage.
