# Changelog

Dates are UTC, the day the version reached npm.

## 0.12.1 (2026-12-24)

- `posts add-channel|remove-channel|backfill|retry-left-out|caption`, `channel-sets add|remove|delete|template|announce`, `clients announce`, `broadcast edits list|get|update`, `broadcast diff|apply`, `broadcast timeline|stage|stages reopen`, `campaign add --now|--again|--at`, `keys create --test-only|--group`.
- Short ids (8 or more characters) wherever an id is taken; tables print them. `--help` per command shows its own fields and one example. `posts import --dry-run` ends with what the batch costs.
- `channel-sets remove <set>` with no channel asks before deleting the set.

## 0.10.12 (2026-12-21)

- `campaign status`: the code with its state (`fallback` when the mint failed), and `would ping …` for a test send with pings off.

## 0.10.11 (2026-12-21)

- `campaign status` says what is next while a server waits (approval workflow, sending, held); the dry run prints `APPROVAL` when the workspace's approval workflow also holds each send.

## 0.10.10 (2026-12-21)

- `campaign versions`, `campaign restore`, `campaign diff <c> -f export.json`; `edit --dry-run` prints the plan after the change; `edit -f export.json` applies every setting; `--notify` on edit; `--test`/`--preset` on edit refused; `--by` is a list; spans like 1h30m checked; a 409 from a concurrent edit is retried once when the fields do not overlap.

## 0.10.9 (2026-12-21)

- `campaign edit` (every create option, `--dry-run`, a diff, `--version`, `--force`), `campaign unhold`, `campaign export -o`, `campaign promote`, `campaign move --only-start` (moves everything with the start by default); `create`/`edit -f` take an export.
- Planned confirmations show in `campaign status` before they are asked.

## 0.10.8 (2026-12-21)

- `campaign create --test` sends `test: true` (the API's new field) and is in `indrava help` (with `--ends none` and `--dry-run`); a test campaign's dry run and `campaign status` say TEST.

## 0.10.7 (2026-12-21)

- `campaign status`: PINGS readable (`name=roleId`, `everyone`, `nobody`), SERVER shows the key and its name.
- `campaign create --test` makes a test campaign (server side): it runs on the file's test group, marked TEST.

## 0.10.6 (2026-12-21)

- `campaign create --dry-run`: late-wave codes use the server key the API now answers for each hold.

## 0.10.5 (2026-12-21)

- `campaign create --dry-run`: a held server named by its name or partner key (not only its server key) gets its code as of its release, labelled "minted at release".

## 0.10.4 (2026-12-21)

- `campaign create --dry-run`: a server sent in a late wave (`--hold`, a standing server hold or the file's) shows its code as of its release, the time the server's answer gives; CODE times are the clock of the zone they name (before: UTC with the zone's name).

## 0.10.3 (2026-12-21)

- `campaign create --dry-run`: each CODE line resolves at that server's own send time (the campaign start; a held server its release), so `send`, `{mon}{dd}` and the window match what the real run mints.

## 0.10.2

- `indrava campaign create -f <broadcast file>` sends the file as `broadcast send` would (parts, pings, codes, themes at send time) to its group at `--at` (`--test`: the test group); each held server gets it later as a wave of its own. `--dry-run` prints the file's plan (as `broadcast plan`), then the start, the end (`ends: default 3d`, or `--ends none` for no end), how many servers send at the start, each hold with its release, and when the start and each late wave are confirmed. A plan with errors is refused before anything is made. Needs `@indrava/sdk` 0.8.1.

## 0.10.1

- `indrava campaign create --dry-run` prints what it would make: start and end, theme, each hold with its release time, and when the start is confirmed; it saves nothing. A file's own `themes` and `theme` work in `campaign create` as in `broadcast plan`. A second create of a name that is still live is refused ("use update or clone").

## 0.10.0

- `indrava campaign create|list|status|timeline|logs|diff|export|move|pause|resume|cancel|update|hold|release|add|remove|confirm|reject|snooze|undo-edit`, `indrava servers hold|holds|find`, `indrava notify add|list|remove` and `indrava calendar [--days 14]`: campaigns with natural dates (`--at "tomorrow 6pm"`), holds, confirmations and notifications; `-i` asks the questions and ends with the plan; every one takes `--json` and `--dry-run`. Needs `@indrava/sdk` with campaigns.

## 0.9.0

- `indrava partners roles check [--partner <key>] [--probe] [--json]`: a table of partner, role, id, Discord name, status and why. Needs `@indrava/sdk` 0.7.0.
- `broadcast plan` PING lines carry each role's status and Discord name; a role that cannot ping is a WARN naming partner, role and why, and `plan --strict` makes it an error (exit 2).

## 0.8.0

- `indrava partners roles set <partner> <name> --everyone` (or `--here`) makes a role that pings @everyone / @here; `roles.csv` takes `everyone` / `here` as the id. Needs `@indrava/sdk` 0.6.0.
- `broadcast plan` lists each partner's pings as `everyone`, `here` or role names, warns where @everyone is not allowed, and lists exclusions (`EXCLUDE Kenji from post (file: partner kenji)`); a partner left out of the post gets no code lines. Files take `exclude` and `pingOverrides` (see the SDK 0.6.0 notes).
- `indrava partners roles set <partner> <name> "<id1> <id2>"` gives a name several role ids (all ping together); `"ping": ["giveaway|default"]` means the partner's default roles; `{partner.roles}` renders `@everyone` / `@here` for a partner that pings them. Needs `@indrava/sdk` 0.6.0.

## 0.7.0

- `broadcast plan|preview|send` take `--at <date>` and `--theme <name|auto|none>` (a file's themes are seasonal variants of its base; the output names the theme); `broadcast themes -f file` lists the themes and the days the workspace calendar gives each. Needs `@indrava/sdk` 0.5.0.
- `broadcast diff|apply|edit|reply` use the theme the sent post went out in; `plan` checks every theme and names the block or button of a bad link. Needs `@indrava/sdk` 0.5.0.

## 0.6.7

- Runs on `@indrava/sdk` 0.4.5 (edit dry runs with a per-partner preview, a send's rendered content).

## 0.6.6

- Runs on `@indrava/sdk` 0.4.4: `plan` and `preview` refuse an empty or not-http(s) `{value.x}` link or button.

## 0.6.5

- Runs on `@indrava/sdk` 0.4.3: `preview --test --mint` retries a failed test code; `plan` stops an empty `{value.x}` link or button.

## 0.6.4

- Runs on `@indrava/sdk` 0.4.2: test previews fill `{code.url}` and `{code.deal}`, `--mint` finds a reused per-server code, and `plan` stops an empty `{code.url}`.

## 0.6.3

- Runs on `@indrava/sdk` 0.4.1: test sends render `{code.url}` and `{code.deal}`, and an empty or
  non-http(s) button or link address stops plan, preview and send with the partner and variable named.

## 0.6.2

- Runs on `@indrava/sdk` 0.4.0.

## 0.6.1

- `servers set-code --csv file --yes` saves (the `--yes` was lost, also as a global `--yes` before the command); the dry run checks each row with the API's rule (A-Z, 0-9, at most 12, one word per server) and prints the problem on that row.
- `servers set-code --from <rule> --only-missing`, repeatable `--set <serverKey>=<CODE>` and `--json` (`[{serverKey, serverName, old, new, status, error}]`).
- `partners roles from-variable` lists the partners it set and takes `--remove-variable`.
- Built on `@indrava/sdk` 0.3.3.

## 0.6.0

- Built on `@indrava/sdk` 0.3.0: broadcast files (plan, preview, send, diff, apply, edit, reply, unsend, export), codes helpers, uploads, waits and channel words are SDK functions the CLI calls, so the CLI and the SDK answer the same.
- `partners roles <partner>` lists a partner's named roles; `partners roles set <partner> <name> <id> [--default] [--label ..]`, `remove`, `import -f roles.csv` (partner,name,id,default,label) and `from-variable <variable> --name <name>`.
- Broadcast files take `ping` (default, none, names, `a|b` chains, here, everyone) on the post and per part, and `pingOverrides` by group, partner, server or tag. `plan` prints a `PING` line per part and partner and warns about a name a partner lacks, an unknown name, a role the check found missing or not mentionable, and a part that pings twice; `--json` has `pings`.

## 0.5.0

- `servers set-code --from "{value.coupon_code|replace:20$:}" [--group X] [--yes]` renders a code word per server (dry run unless `--yes`, refuses duplicates, saves all or none); `--csv file` takes `serverKey,code` lines. Modifiers `|replace:<regex>:<text>`, `|trimEnd:N`, `|stripDigits` work in patterns and metadata.
- `broadcast plan` exits 0 when clean, 2 when it found problems, 1 when it could not plan (sign-in, scope, network); `--json` prints the whole plan: `parts`, `partners`, `codes` (server, suggested, pattern, variables, override, metadata, window with `zone`, discount, fallback) and every problem as `{level, code, partner, part, message}`.
- `plan` prints the timezone next to each code's window, `FALLBACK` for a server that would show the fallback code, the code source the name resolved to (`PROVIDER`) and a WARN when two sources share the name. It needs only `codes:read`.
- A missing-scope error says `or run \`indrava keys request-scope <scope>\``; `keys request-scope <scope>`asks for it (same as`request-scopes`).
- `broadcast send --open` prints each message's jump link (`OPEN` lines) and opens the first.
- `codes list --post <id> --table`: server, partner, group, code, state, ends, redemptions, revenue.
- `codes programs list|get|set <name> -f program.json|delete <name>`: named code programs; a file says `codes: {program: "<name>"}` and its own fields win over the saved ones.
- `codes provider-test "<code source>" -f x.yaml [--server <key>]` sends the provider the exact mint body a send would (a test code), prints the answer, then the matching deactivate.
- `broadcast preview --test --mint` makes the file's codes as test codes and draws the message with the provider's real `{code}`, `{code.url}` and `{code.deal}`.

## 0.4.1

- `broadcast schema --codes` prints every field of the `codes:` key, as the API checks it.
- `codes list --group --season`, `codes leaderboard --by file|season`.
- `codes pattern --partner <key> --file <name>` uses the partner's variables and prints a charset and length verdict (exit 1 when too long).
- `broadcast plan` prints each server's matched override and rendered metadata when the API sends them.

## 0.4.0

- Discount codes in a broadcast file: a top-level `codes:` key (provider by name or id, `codePattern`, `discount`, `window` with `send + 30d`, `expiresAt`, `persist`, `overrides`, `remind`). Each server's code is minted before the send and is `{code}`, `{code.url}`, `{code.endsAt:R}`, `{code.discount}` in every part; `--again` mints a new set, `send --test` mints test codes.
- `plan` prints each server's suggested code, window, discount and every problem (empty, too long, no `{server.code}`, two servers with one code); `preview` shows the suggested code. Nothing is minted by either.
- `codes list|get|revoke|extend|deactivate|export [--csv]|leaderboard` (`--post`, `--file`, `--by group|post`), `codes pattern "{server.code}{season}{yy}"`, `codes seasons`.
- `servers set-code <key> WOLVES` and `groups set-code "Crossly VIP" VIP`: the tokens `{server.code}` and `{group.code}` (unique in the workspace).

## 0.3.3

- Windows: local files in a broadcast file (`C:\\...`, `C:/...`, `.\\x.png`, bare names) are uploaded like any other path.
- `allowDuplicate` in a broadcast file goes on the send only, so `plan` no longer refuses it.
- `preview --out x.png` prints the absolute path written, and fails when Chrome wrote nothing.
- Card blocks, embeds and edit patches may name a part's file by media id.

## 0.3.2

- `allowDuplicate: true` in a broadcast file (top level or under `settings`); `--again` sends again even when the same content went out within 24 hours.
- Blocks, embeds and buttons under `settings` are every part's, and their local files are uploaded like a part's own.
- `indrava broadcast schema` prints every card block's keys from the API reference; a block written `{ type: ... }` is refused with the right form.
- `plan` lists the partners' keys; `preview` without `--partner` shows the group's only partner.

## 0.3.1

- A broadcast file may name files from the home folder (`~/media/tour.mp4`).
- The API reference now lists every card block and Discord setting; a path sent as a media id is refused with what to do instead.

## 0.3.0 (2026-12-20)

- `broadcast plan|preview|send|diff|apply|edit|reply|export -f broadcast.yaml`: a whole partner broadcast in one YAML or JSON file, with its parts, embeds, buttons, local media and pictures, edits, replies and variables. `send --test` reaches the test group only; the same file sent again returns the same post.
- In that file a part can be a card laid out as `blocks` (text, galleries, separators, files, buttons, collapsibles, containers), a `poll`, or a message with its own sender name and picture. `{name|t:R}` writes a Discord timestamp. `apply` can change a sent message's files.
- `broadcast preview --partner <key> --out preview.html` (or `.png`, which needs Chrome; `--mobile`): one partner's messages drawn, nothing sent.
- `posts unsend <id> [--partner key] [--part 2]`: delete a broadcast's messages from Discord.
- `posts watch` and `--wait` end when every part is out, not after the first, and show `published (1 of 4 parts)` meanwhile.

## 0.2.20 (2026-12-18)

- `broadcasts live values set <post-id> --data '{"values":{"entries":412},"perPartner":{"<partnerId>":{"entries":37}}}'`, `values get`: live numbers filled into `{value.<key>}`; sent messages are re-edited at most once a minute.
- `broadcasts live edit-send <send-id>`: edit one partner's message alone.
- `broadcasts live scheduled-edits create|list|cancel`: change the sent messages at a time.
- `broadcasts posts edit-all`: `partIndex` and `patch` (one embed field, one button), and a result per partner.
- `broadcasts partners brand <id>`, `broadcasts partners by-key <key>`; `broadcasts sends list` shows Discord ids, jump links and clicks.

## 0.2.19 (2026-12-18)

- `members invite-link create`: `--email <address>` and `--sign-in <method>` (both repeatable; `google`, `password`, `passkey`, ...) limit who may join; `--approval-expires 7d` lets an undecided join request lapse.
- `members invite-link rotate <id>`: a new URL for the link, printed once; the old one stops working.
- `members invite-link list --status expired|used_up`.
- `keys request-scopes <scope...> [--reason "..."]`: the request now lives at Atlas; a 403 for a missing scope says whether one is already waiting (`scopeRequest`).
- `members invite` with a key: the key is recorded as the inviter.

## 0.2.18 (2026-12-18)

- `members invite-link create|list|get|revoke`: a link anyone can join through, with `--role`, `--access-role`, `--channel`, `--channel-set`, `--client`, `--uses` (default 1), `--expires` (default 7d, at most 30d), `--domain` (repeatable), `--require-approval`, `--label`, `--allow-admin` (single use only), `--dry-run`, `--json`. The link is printed once.
- `members join-requests [list|approve|reject] <id>` for links that need approval.
- `members invite --expires 7d|never --message "..."`; invitations show delivery status.
- `members invitations` hides revoked and expired ones; `--all` shows them.
- `keys request-scopes <scope...>` asks the workspace owner to add scopes to the current key; they approve it in Developers → API keys.

## 0.2.17 (2026-12-18)

- `members invite <email>` invites a person to the workspace with everything they get on joining: `--role`, `--access-role`, `--channel <name|id|set>[=level]` (repeatable), `--channel-set`, `--client` (repeatable), names or ids. `--no-send` makes a link and prints it once; `--upsert` replaces a pending invitation; `--dry-run` checks everything and creates nothing; `--json`. Exit 0 created, 1 refused (with the error code), 2 bad usage.
- `members invitations [--status pending]`, `members invitations get|resend|revoke <id>`; a resent link invitation prints its new link.
- `members set-role <user-id> --role <role>`, `members remove <user-id>`, `members count`.
- `members list` shows each member's access role, own-posts-only and client limits.
- `indrava --version` says when a newer release is on npm (checked at most once a day; `INDRAVA_NO_UPDATE_CHECK=1` turns it off).

## 0.2.16 (2026-12-12)

- `posts patch <id> --dry-run` asks the server and prints each channel's parts before (`-`) and after (`+`).
- `posts patch --status scheduled --campaign 'short*' --data '{...}'` (no id) applies the patch to every matching post (PATCH /posts); `--ids a,b` picks posts by id. `--dry-run` shows each post's before/after.
- `links retarget --post-id <id> [--from <url>] --url <url>` points a post's short links (published ones included) at a new address; `--id` for one link.
- With the API of 2026-12-12: a `copy` change through `posts patch` replaces the first comment instead of adding a second, and rewrites links inside the text; channels edited by hand keep their parts.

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
