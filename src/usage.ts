export const USAGE = `indrava <command> [options]

  login                      sign in in the browser (device code)
  login --key                paste an API key instead (or pipe it on stdin)
  logout                     forget the stored credential
  whoami                     the workspace, scopes, plan and timezone of the credential
  doctor                     the API in use and where it came from, the key, the workspace,
                             CLI and API versions, and what looks wrong
  --version, -v              the CLI's version
  connect <provider>         make a connect link, print it, wait until it is used
                             [--client name] [--expires 7d]
  channels connect <provider> connect an account: OAuth platforms print the sign-in URL (and
                             open it, unless --no-open); typed-field platforms list their
                             fields, then take --field key=value ...; --invite makes a link
                             for someone else instead [--client name] [--expires 7d]
                             [--add-to-set <set>] the connected channel joins that set
                             [--template-from <channel-id>] and starts with that channel's template
  channels list|show <id>|rename <id> --name x
                             list: a header row, then id provider handle name status clientId
                             sets (the sets it is in) template (own, or the platform's default)
                             [--fields a,b,c] any of the channel's fields (also with --json)
  channels defaults <id> --set key=value ...   post settings new posts start with
  channel-sets add <set> <channel-id> ...   add channels to a set (id, or its name when only
                             one set has it) [--template-from <channel-id>] a channel without
                             a template of its own gets a copy of that channel's
                             [--apply-to-scheduled] also add them to the scheduled posts made
                             from the set [--dry-run] what would happen, nothing changed
  channel-sets remove <set> <channel-id> ... [--apply-to-scheduled] [--dry-run]
                             takes channels out of a set; the set stays
  channel-sets delete <set> [--dry-run]   delete the whole set (its channels stay connected).
                             "channel-sets remove <set>" with no channel also deletes it, but
                             only after a y/N question naming the set, or with --yes; without
                             a terminal and without --yes it exits 2 and deletes nothing
  channel-sets save --name x --channel-ids a,b [--id <id>] [--template-from <channel-id>]
                             [--apply-to-scheduled] [--dry-run]   replaces the set's channels;
                             says how many scheduled posts were made from the set
  channel-sets template <set>   the set's default template: what a channel added to the set
                             starts with when it has none of its own (its platform's version,
                             else the default, else a copy of the set's template channel's)
                             [--from <channel-id>] store a copy of that channel's template
                             [--file tpl.json|yaml] store one from a file (text, title,
                             firstComment, settings) [--clear] remove it
                             [--provider mastodon] that platform's version, not the default
                             [--dry-run] checked by the server, nothing stored
  channel-sets announce <set> <destination-id> ...|none [--dry-run]   where a post made from
                             the set by an API key without announce is announced (none: nowhere)
  clients announce <client> <destination-id> ...|none [--dry-run]   the same for a client's
                             posts (a set's own default comes first)
  channel-templates get <channel-id>   the channel's template, or both built-in texts and the rule
  set-templates list         starter content the web composer loads for a set (API posts use
                             channel templates)
  announcements update <id> --api-default true   also announce posts made by an API key
  channels options <id> <field> [--<other-field> value]   choices of a live field
  clients list|create --name x|assign --client <name> --channels a,b [--dry-run]
  keys create --name x --scopes a --scopes b [--group <group-id> ...] [--test-only] [--dry-run]
                             --group locks the key to those broadcast groups: it can send there
                             and nowhere else. --test-only picks the workspace's test group
                             (several: name one with --group). keys list|revoke <id>
  posts status <id>|approve <id>
  broadcasts groups|partners list    broadcasts check --group <id>
  broadcasts send-test --group <id> -f message.json
  broadcast plan -f x.yaml   a whole partner broadcast in one file: what it sends, to whom, and
                             everything that would stop it (nothing is sent) [--test]
  broadcast preview -f x.yaml [--partner <key>] [--test --mint]   one partner's messages as JSON, or drawn
                             (no --partner: the group's only partner; plan lists the keys):
                             --out p.html (or p.png, needs Chrome) [--mobile]
  broadcast send -f x.yaml   send every part, wait for all, schedule the timed edits and replies.
                             [--only <partner|server> ...] those partners alone (plan --only shows them);
                             [--test] only the test group; [--open] print each message link, open the first; [--again] a new post for the same file,
                             also when the same content went out within 24 hours (allowDuplicate);
                             a file with "codes" mints each server's discount code first, --again
                             mints a new set (plan shows each server's code, window and problems)
  broadcast diff|apply -f x.yaml <post-id>   what the file changes in a sent post; apply edits it
                             (parts, and its scheduled edits and replies by name: create, move, rewrite, cancel); apply prints
                             the plan first and edits each message in place. A change Discord cannot make in place (a card
                             back to a plain message, a message with files into a card) is listed as REPLACES and refused
                             before anything changes, unless [--allow-replace]: then that message is deleted and sent
                             again in every server. [--dry-run] the plan only
  broadcast edit|reply -f x.yaml <post-id> [--id n]   run one of the file's edits or replies now
                             all: [--var name=value] over the file's vars, [--yes]
  broadcast sends <post-id>   what each partner got: who the send meant to ping, who Discord pinged, and any mismatch;
                             first each edit and reply with how it ended ("32 done, 3 skipped (1 dead webhook,
                             1 message gone, 1 superseded)") and its servers that are not done, then superseded copies
  broadcast edits list <post-id> [--all]   the post's scheduled edits still to run; --all: every one, with how it ended
  broadcast edits get <edit-id>   one scheduled edit with each server's state
  broadcast edits update <edit-id> [--at <time>] [-f change.json | --patch '<json>'] [--dry-run]
                             move or rewrite a scheduled edit that has not run (the JSON is the body of a new one)
  broadcast timeline <post-id> [-f timeline.yaml | --ends <time> [--tz <zone>]] [--dry-run]   a post's end and stages (ended, winners); alone: show it. --ends is read in this computer's zone unless it has an offset or --tz
  broadcast stage <post-id> <name> [-f winners.json] [--no-winner <text>] [--wait [seconds] | --no-wait] [--dry-run]   run a stage once, with each server's reply data; waits for every server's final state on a terminal (--wait elsewhere, 60s unless said), exit code 1 when it failed
  broadcast stages reopen <post-id> --ends <time> [--tz <zone>] [--dry-run]   put the buttons back and schedule the stages again
  broadcast export <post-id>   a sent post as such a file
  broadcast themes -f x.yaml   the file's themes (seasonal variants), the parts each patches and the days the calendar gives each
                             plan|preview|send also take [--at 2026-12-20] [--theme name|auto|none]: the day a theme is picked for
  broadcast schema [--codes]   every card block and its keys, or the "codes" object, as the API checks them
  codes list|get <id>|revoke <id>|extend <id> --ends <when>|deactivate|export [--csv]|leaderboard
                             list: [--post <id> [--table]] [--file <name>] [--group <name>] [--season <s>] [--state s] [--server key] [--test true]
                             leaderboard: [--by server|group|run|post|file|season]
  codes pattern "<p>" [--server <key>] [--group <name>] [--partner <key>] [--file <name>] [--at <date>]
                             one code a pattern gives, its variables and a length verdict
  partners roles <partner>|set <partner> <name> <id> [--default] [--label t]|remove <partner> <name>|import -f roles.csv|check [--partner <key>] [--probe]|from-variable <var> --name <n> [--remove-variable]
                             a partner's named roles: a post's ping: [name] pings only those
  campaign create -f <file> [--name n] [--at "tomorrow 6pm"] [--tz zone] [--ends d|none] [--test] [--dry-run] [--exclude a,b | --only a,b] [--hold a,b --until d [--on-release send|skip|ask] [--reason t]] [--confirm start,late-waves --lead 1h --timeout 30m --on-timeout hold|send|cancel] [--notify discord:x|email:x|webhook:x] [--spread 10m] [-i]
  campaign list|status|timeline|logs|diff <c> [--at <date>]   a campaign: one screen of state, next action, per-server table, holds
  campaign edit <c> [--at d] [--only-start] [--tz z] [--ends d|none] [--name n] [--theme t] [--spread 10m|none] [--confirm start,late-waves|none --lead --timeout --on-timeout --by] [--hold a,b --until d --on-release r --reason t] [--unhold a,b] [--exclude a,b] [--include a,b] [--only a,b|none] [--notify x] [-f file] [--version n] [--force] [--dry-run]
  campaign diff <c> -f campaign.json|versions <c>|restore <c> <version> [--dry-run]   review an export, list and restore versions
  campaign unhold <c> <server...> [--dry-run]|export <c> [-o campaign.json]|promote <c> --at d [--name n] [--tz z]   create -f takes an exported campaign.json
  campaign move <c> --at d [--only-start]|pause|resume|cancel [--delete-messages] <c>|update <c> -f file [--force]|undo-edit <c> <edit>
  campaign hold <c> <server...> [--until d] [--reason t] [--on-release r]|release <c> <server...> [--now] [--dry-run]|add <c> <server...> [--dry-run]|remove <c> <server...>
  campaign release|add <c> [server...] [--now] [--again key,key] [--yes]   After the first send (needs CLI 0.12.0): one message per server per campaign.
                             release, unhold and add first print "will send to: ..." and "already has it, will not send: ...", then ask;
                             without a terminal add --yes, --dry-run prints and stops. A server that has the message is never sent it
                             again by release, unhold, resume, move, update or add; only --again <its key> sends a second copy.
                             add <c> <server> --now gives a late server the original message, its own code and the pending edits and replies.
                             add <c> <server> --at "<time>" [--tz <zone>] holds the added servers until then, then sends them the same way.
                             release, unhold, add: --dry-run prints WOULD SEND <server> <partner> (<n> parts) and SKIP <server> <partner>: <reason> for the whole wave; the real run "sent to N partners: a, b"
  campaign confirm <c> [--action start] [--without a,b]|reject <c> --reason t|snooze <c> [--for 30m]
  servers hold <server> --until d [--reason t]|holds|find <text>   workspace holds: a server kept out of every campaign
  notify add --campaign <c>|--all --to discord:x|email:x|webhook:x --events a,b [--digest hourly]|list|remove <id>
  calendar [--days 14]       what sends in the next days, conflicts marked; every campaign command takes --json and --dry-run
  codes programs list|get <name>|set <name> -f program.json|delete <name>
                             saved code programs: a file says codes: {program: "<name>"} and its own fields win
  codes provider-test "<code source>" -f x.yaml [--server <key>]
                             sends the provider the exact mint a send would (a test code), then the deactivate
  codes seasons [set -f seasons.json]   the seasons and holidays {season} and {holiday} use
  servers set-code <key> <CODE|none>    a server's {server.code} (unique across servers and groups)
  servers set-code --from "<expr>" [--group X] [--only-missing] | --csv f [--set key=CODE]... [--yes] [--json]   many at once: old -> new per server (A-Z, 0-9, 12 at most), dry run unless --yes, all or none
  groups set-code <name|id> <CODE|none>   a group's {group.code}
  campaigns list|create -f campaign.json|results <id>
  announcements list|add|update <id>|remove <id>   Slack/Discord channels that get a card
                             when a post is out (needs a key with settings:write)
                             add --type discord --url <webhook> --name x [-f style.json]
  announcements test [--id <id>|--type t --url u] [--post-id p] [--dry-run]   send a sample
                             (--dry-run: the payload and files, nothing sent)
  announcements render [--id <id>] [--style '{...}'] [--post-id p]   the exact message JSON
  announcements emoji-pack --id <id>   platform logo emoji into the destination's style
  commands                   every command, one per API operation
  posts list                 [--status draft|scheduled|published|failed ...] [--limit n] [--table]
  posts create               save a draft          --text "..." --channel <id>
  posts schedule             publish at a time     --text "..." --channel <id> --at <time>
                             --at takes ISO with Z/offset, or local "2026-12-12 20:00", or 20:00
                             with --date 2026-12-12; local times are read in --timezone <IANA>,
                             else the workspace's zone (whoami). Also posts reschedule|patch.
  posts publish              publish now           --text "..." --channel <id>
  posts preview <id>         how each channel will show a saved post
  posts preview              what publishing would send, a row per channel: text, link,
                             first comment, cover, problems (a server dry run) [--table]
                             [--text-only] leave the media out of the checks
                             all four also take --data <json|@file|-> (or -f file): the
                             whole body, with --text, --channel, --media and --at over it
                             [--print-body] the exact JSON sent to POST /posts, on stderr
                             (with --dry-run: printed, nothing sent)
  posts watch <id>           follow a post until every channel is done (see --wait)
  posts caption <id>         each channel's caption as plain text, ready to paste (TikTok's
                             inbox carries the video only) [--channel <id|platform|@handle>]
  posts submit <id>          send a draft on its way: for approval where the workspace asks
  posts enqueue <id>         schedule a draft at the next free slot of each channel
                             [--skip-blocked] take channels that cannot publish off the post
  slots set --channel <set|ids,...> --at 20:00 [--at 09:00] [--days daily|weekdays|weekends|mon,wed]
                             [--timezone Zone]   the same posting times on every channel of a
                             set (name or id) or list; queue set-zone --channel ... sets the zone
  posts delete <id>          delete a post
  posts unsend <id>          delete a partner broadcast's messages from Discord
                             [--partner key key ...] only theirs [--part 2] only that part (from 1)
                             [--superseded] only the older copies a resend or late send left behind (the
                             current message stays); with [--dry-run] it lists them and deletes nothing
  posts resend <id> --partner key ... [--parts 1,2] [--dry-run] [--force]
                             send its parts again through the partners' current webhook (after
                             a webhook was replaced: the old messages cannot be edited)
  posts add-channel <post> <channel ...>   [--dry-run] [--allow-duplicate]
                             add channels to a saved post, built as if they had been there
                             when it was scheduled; a published post sends to them now
  posts remove-channel <post> <channel ...> [--dry-run]   take channels off a post (not its only one)
  posts backfill <post> --channel <channel ...> [--at now|"2026-12-30 20:00"] [--dry-run]
                             [--allow-duplicate]
                             send a published post to one more channel, as the same post;
                             with a time it waits until then (posts get: backfills;
                             posts remove-channel calls a waiting one off and dismisses a
                             failed one; asking again replaces a failed one)
  posts retry-left-out <post> [--dry-run]
                             try the channels the post left out again (posts get: leftOut)
  media upload <file>        add an image or video; prints the id for --media
                             [--cache] a file sent before (same content) is not sent again
  posts import <file>        create many posts from a .csv, a JSON array or NDJSON of posts
                             schedule -f bodies (local media paths uploaded)
                             [--mode draft|schedule|queue] [--format ISO|...] (CSV dates)
                             [--timezone Zone] [--dry-run] a row per post: local time, UTC,
                             channels, problems, then what the batch costs per channel (X
                             credits, YouTube quota) and the rows left out
                             (balance, already scheduled, left after; on an older API:
                             "costs unavailable on this server")
                             [--allow-duplicate] also rows that repeat a post already
                             planned on the same channel within a day
                             [--batch-key k] a retry is safe
                             a post or row may say sameTimeAs: <post id> or alignWith:
                             <idempotency key> in place of a time: it takes that post's time
                             [--every 1d|12h|30m --at 20:00 --start 2026-12-12 --timezone Zone]
                             posts without a time get one each, in file order, in --timezone
                             or the workspace's zone (days keep the
                             wall clock across DST; without --start: the next --at from now)
                             CSV columns (any order, one row per post): text (thread parts
                             split by a "---" line), date, time (or datetime), timezone,
                             draft, client, tags (a|b), channels (names or ids, a|b) or one
                             TRUE/FALSE column per channel name, link, first_comment
                             (firstComment), headline body short title hashtags (also
                             copy.headline copy.body copy.short copy.title copy.tags
                             copy.link copy.firstComment), video cover captions (local paths
                             or media ids), media_ids (a|b), media_url_1..10, alt_1..10,
                             thumbnail_url, campaign (utm_campaign), standard (JSON, e.g.
                             {"firstCommentDelayMinutes":3,"links":{"shorten":true}}), id
                             (updates that post), <platform>.<setting> (e.g. youtube.title)
  analytics overview         totals for a period   --from <ISO time> --to <ISO time>
  usage                      the plan, what is used of each limit, API requests per day
  webhooks list|get|create|update|delete|test|deliveries   manage webhook endpoints
  webhooks rotate-secret <id>                 a new signing secret (the old one works 24 h)
  webhooks redeliver <id> <delivery-id>       send a delivery again
  links domain setup <host> [--platform x] [--write file]   a short-link domain's DNS records or
                             forwarding rules (also "links domains setup"; --platform
                             cloudflare-worker, next, nginx, ...; --write saves the snippets)
  setup links                link defaults for every channel (or --channel words), then a
                             preview of a sample post: [--first-comment] the link goes in
                             the first comment [--delay 3] minutes after the post;
                             [--shorten] short links; [--utm-source x] [--utm-medium y]
                             (platform: each channel's own); [--domain host] a verified domain
  links domain dns <host> [--cloudflare-token t]   add the domain's DNS records: through a
                             Cloudflare API token (then verify), else a Domain Connect link

  Every API operation is also a command, named after it: "indrava commands" lists them.
    indrava channels list
    indrava media import-url --url https://example.com/a.png
    indrava feeds save --data @feed.json
  Values in the address come first (<id>), every other input is --name value; repeat a
  flag for a list. --data takes the whole input as JSON: text, @file, or - for stdin.

  --text, --channel and --media repeat: several --text make a thread, several --channel
  cross-post, --media attaches files to the first part.
  --channel     an id, a channel set's name, @handle, a channel name, a platform (instagram),
                or all; the first that matches wins, in that order. "all" is every publishing
                channel (partner broadcast channels left out); "all+broadcast" adds them. A word that matches several
                channels exits 2 listing them. Preview and --wait print what each word became.
                In --data: "channels": "all" | ["name", ...]; targets[].channelId takes the same.
  --media       a media id or a local file (uploaded once, cached by content). In --data:
                "media": ["a.jpg", ...] or { "video", "cover", "captions" } (local paths or ids).
                "campaign": "spring" in --data sets utm_campaign on every channel's links.
  --skip-blocked with posts create/schedule/publish/preview: a channel that cannot take the
                post (paused, disconnected, platform refusal such as Pinterest trial access)
                is left out and printed as "Left out ..." instead of failing the post. On by
                default when a --channel word is a channel set (--data skipBlocked:false: off).
  --idempotency-key <key>  with posts create/schedule/publish: a retry returns the same post
  429 (rate limited): every command waits for Retry-After and retries, up to 5 times, with
                the same Idempotency-Key, so a retried send never makes a second post.
  --wait        with posts create|save|schedule|publish|retry: follow the post, a line per
                channel status. publish/retry/save with action "now": until every channel is
                published or failed. schedule/create: only until the post is accepted
                (scheduled, a draft, awaiting approval), not until its time comes.
                "Waiting in the inbox" counts as done with a note; --wait-inbox keeps waiting.
                --timeout <seconds|10m> (default 600). Exit 0 published, 1 failed, 2 timed out.
  --json        machine-readable output on stdout (errors as JSON on stderr)
  --yes         publish or schedule to more than 5 channels, or to "all", without asking
                (it lists them and asks on a terminal; without one, it exits 2 with the list)
  --dry-run     print the request a write would send, send nothing
  --client      a client by name, for any command that takes clientId
  -f <file>     the whole input as JSON from a file (same as --data @file)
  --api-url     API to talk to (default: $INDRAVA_API_URL, else the one you logged in to, else https://api.indrava.net)
  $INDRAVA_API_KEY overrides the stored credential (for CI and agents).

Exit codes: 0 ok, 1 the API refused or failed, 2 bad usage, 3 not signed in.`;
