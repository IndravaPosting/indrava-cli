# indrava

The command line of Indrava, a social media scheduler. A thin client of the REST API: every
operation is a command.

```sh
npm install -g @indrava/cli      # or: npx @indrava/cli <command>
export INDRAVA_API_KEY=<a key from the Developers screen>   # or: indrava login

indrava whoami --json                                   # workspace, scopes, plan
indrava doctor                                          # API address and source, key, versions, hints
indrava posts create --text "Hello" --channel <id>      # a draft
indrava posts preview --text "Hi" --channel instagram --channel @crossly --media ./clip.mp4
                                                        # a row per channel, nothing saved
indrava posts publish --data @post.json --wait          # the body from a file; exit 0 once out
                                                        # (an "action" in the file must match the command)
indrava posts watch <id>                                # a line per channel status until done
indrava posts import posts.csv --dry-run                # check a CSV before creating anything
indrava usage                                           # plan limits and API requests per day
indrava setup links --first-comment --delay 3 --shorten --utm-source platform --utm-medium social
                                                        # link defaults, then a sample preview

indrava webhooks create --name CRM --url https://example.com/hook --events '["post.published"]'
indrava webhooks list
indrava webhooks test <id>
indrava webhooks deliveries <id> --status failed
indrava webhooks redeliver <id> <delivery-id>
indrava webhooks rotate-secret <id>
indrava announcements list                              # Slack/Discord channels told of published posts
indrava announcements add --type discord --url <webhook> --name socials -f style.json
indrava announcements render --id <id> --post-id <post> # the exact message JSON and files, nothing sent
indrava announcements test --id <id> --dry-run          # the same, for the sample post
indrava announcements update <id> --enabled false
indrava announcements remove <id>
```

A whole Discord partner broadcast in one YAML or JSON file (parts, embeds, card blocks, polls,
buttons, local media, edits, replies, variables):

```sh
indrava broadcast plan    -f giveaway.yaml               # who gets what, and every problem
indrava broadcast preview -f giveaway.yaml --partner acme --out preview.html  # keys: see plan
indrava broadcast send    -f giveaway.yaml --test        # every part, to the test group only
indrava broadcast send    -f giveaway.yaml --yes         # for real; a second run sends nothing new
indrava broadcast plan    -f giveaway.yaml --at 2026-12-20   # the post as it goes out that day, theme named (--theme <name|none>)
indrava broadcast themes  -f giveaway.yaml               # the file's seasonal themes and the days each covers
indrava broadcast diff    -f giveaway.yaml <post-id>     # then: apply, edit, reply
indrava broadcast export  <post-id> > giveaway.yaml
indrava posts unsend <post-id> --partner acme --part 2   # delete messages from Discord
```

Discount codes: a top-level `codes:` key in the file (provider by name, `codePattern`
`{server.code}{season}{yy}`, `window: { startsAt: send, endsAt: "send + 30d" }`, `persist`, `overrides`)
mints each server's code before the send; every part may write `{code}`, `{code.url}`,
`{code.endsAt:R}`. `plan` shows each server's code, window (with its zone) and problems without minting; exit 0 clean, 2 problems, 1 could not plan; `--json` prints the whole plan. `send --test --open` prints each message's link and opens the first. `codes list --post <id> --table` shows a post's codes a server to a line.

```sh
indrava codes pattern "{server.code}{season}{yy}" --server wolves   # try a pattern; --partner <key> --file <name> also print a length verdict
indrava broadcast schema --codes                                    # every field of `codes:`
indrava servers set-code wolves WOLVES                              # {server.code}, 12 letters/digits at most; groups set-code "Crossly VIP" VIP
indrava servers set-code --from "{server.name|slug|max:12}" --only-missing --set wolves=WOLVES --yes   # many at once; --csv f; --json
indrava codes list --post <post-id>                                 # also --file, --group, --season, --state, --test true
indrava codes leaderboard --by group                                # server | group | run | post | file | season
indrava codes revoke <id>   # or: codes extend <id> --ends "send + 7d", codes deactivate --post-id <id>
indrava codes export --csv
```

Patterns and window expressions: https://indrava.forumulate.com/docs/rest-api/code-patterns.

The file's format: https://indrava.forumulate.com/help/discord-partner-broadcasts#a-broadcast-as-one-file. Card blocks and their keys: `indrava broadcast schema`, or the
[REST guide](https://indrava.forumulate.com/docs/rest-api/discord-messages).

The announcement commands need a key with `settings:write` (tick it in Developers → API keys);
a key without it gets 403 naming the scope.

`indrava commands` lists every command; `indrava help` prints the usage, `indrava <command> --help`
the usage of one. The npm package needs Node 20 or newer; this source runs on Node 26. The API
is https://api.indrava.net unless `--api-url` or `$INDRAVA_API_URL` says otherwise. The sign-in
is kept in `$XDG_CONFIG_HOME/indrava/cli.json` (`~/.config/indrava/cli.json`; `%APPDATA%\indrava`
on Windows), its secrets in the OS keychain where there is one.
Without `posts:publish` a key only saves drafts.
A `--channel` word is `all` or the first match of: id, channel set name, exact `@handle`, exact
channel name, platform id; preview and `--wait` print what each word became. `all` is every
publishing channel (partner broadcast channels left out); `all+broadcast` adds them. A publish or
schedule to more than 5 channels, or to `all`, lists them (`provider @handle (id)`) and asks on a
terminal; without one it exits 2 unless `--yes`. `channels connect <provider>` prints an OAuth
sign-in URL (opened unless `--no-open`), or the fields to pass as `--field key=value`;
`--invite [--client name]` prints a connect link for someone else.
A post to a channel set leaves out the set's channels that cannot take it (paused, disconnected,
a platform refusal such as Pinterest trial access) and prints `Left out <channel>: <reason>`;
`--skip-blocked` does that for any post, `posts enqueue <id> --skip-blocked` for the queue.
`slots set --channel <set|id,id> --at 20:00 --days daily --timezone <zone>` gives every channel
of a set the same posting times (`queue set-zone --channel ...` only the zone).

## Release

`pnpm --filter @indrava/cli release:pack` (or `node apps/cli/scripts/pack.mjs [out-dir]`) bundles `src`
with esbuild (`npx -y esbuild@0.25.12`, no dependency) into `dist/main.js` for Node 20, writes
the publish `package.json` (MIT, `bin` `dist/main.js`) and runs `npm pack`; it prints the
tarball's path and fails if `dist/main.js` is not in it. `INDRAVA_CLI=<unpacked>/package/dist/main.js
pnpm --filter @indrava/cli test` runs the end-to-end test against the bundle. Publish that
tarball with `npm publish <file>.tgz`. The public repository IndravaPosting/indrava-cli mirrors
this folder.
