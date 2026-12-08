# @indrava/cli

[![npm](https://img.shields.io/npm/v/@indrava/cli)](https://www.npmjs.com/package/@indrava/cli)
[![CI](https://github.com/IndravaPosting/indrava-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/IndravaPosting/indrava-cli/actions/workflows/ci.yml)

The `indrava` command: the command line of [Indrava](https://indrava.net), a social media
scheduler. A thin client of the REST API built on [`@indrava/sdk`](https://github.com/IndravaPosting/indrava-node):
every API operation is a command.

## Install

```sh
npm install -g @indrava/cli     # or: npx @indrava/cli <command>
```

Needs Node 20 or newer.

## 30-second quickstart

```sh
export INDRAVA_API_KEY=<a key from Developers in https://app.indrava.net>

indrava whoami --json                                 # workspace, scopes, plan
indrava channels list                                 # ids for --channel
indrava posts create --text "Hello" --channel <id>    # saves a draft
indrava posts schedule --text "Hello" --channel <id> --at 2027-01-31T09:00:00Z
```

## Authentication

- `INDRAVA_API_KEY` (best for CI and agents) overrides everything else.
- `indrava login` signs in through the browser (device code); `indrava login --key` stores a
  key you paste or pipe on stdin. `indrava logout` forgets it. Stored in
  `~/.config/indrava/cli.json` (mode 0600).
- `INDRAVA_API_URL` or `--api-url` points at another API; the default is `https://api.indrava.net`.

Without the `posts:publish` scope a key can only save drafts (`posts create`).

## Everyday commands

```text
indrava posts list [--status draft|scheduled|published|failed ...] [--limit n]
indrava posts create    --text "..." --channel <id>               save a draft
indrava posts schedule  --text "..." --channel <id> --at <ISO time>
indrava posts publish   --text "..." --channel <id>               publish now
indrava posts submit <id>      send a draft on its way (for approval where the workspace asks)
indrava posts enqueue <id>     schedule a draft at the next free slot of each channel
indrava posts delete <id>
indrava posts import <file.csv> [--mode draft|schedule|queue] [--timezone Zone] [--dry-run]
indrava media upload <file>    prints the media id for --media
indrava analytics overview --from <ISO time> --to <ISO time>
indrava usage                  plan limits and API requests per day
indrava webhooks create --name CRM --url https://example.com/hook --events '["post.published"]'
```

- `--text`, `--channel` and `--media` repeat: several `--text` make a thread, several `--channel`
  cross-post, `--media` attaches to the first part.
- `--idempotency-key <key>` makes a retried `create`, `schedule` or `publish` return the same post.
- `--json` prints machine-readable output on stdout; errors go to stderr as JSON.
- Exit codes: 0 ok, 1 the API refused or failed, 2 bad usage, 3 not signed in.
- Any operation takes `--data <json | @file | ->` for its whole input; other `--name value`
  flags win over it. In the address, values come first: `indrava posts get <id>`.

## Every command

`indrava commands` lists these too. Regenerate with `npm run readme`.

<!-- commands:start -->

### advocacy

| Command | What it does |
| --- | --- |
| `indrava advocacy leaderboard` | Advocacy leaderboard: points, shares and clicks per advocate |
| `indrava advocacy stories` | List advocacy stories |
| `indrava advocacy story-save` | Create or update an advocacy story (a draft until published) |

### agent

| Command | What it does |
| --- | --- |
| `indrava agent ask` | Ask Indrava's assistant to draft or plan posts |

### ai

| Command | What it does |
| --- | --- |
| `indrava ai generation` | List the image and video generators and the credits left |
| `indrava ai image` | Generate an image into the media library |
| `indrava ai video-start` | Start generating a video into the media library |
| `indrava ai video-status <id>` | Get the state of a video generation |

### aiTools

| Command | What it does |
| --- | --- |
| `indrava ai-tools alt-text` | Write alt text for pictures in the media library |
| `indrava ai-tools check` | Check a text for harmful content |
| `indrava ai-tools draft` | Write a post from a brief, a text or a web page |
| `indrava ai-tools hashtags` | Suggest hashtags for a post |
| `indrava ai-tools rewrite` | Change a post, or a passage of it, by any instruction |
| `indrava ai-tools score` | Predict how a draft will engage on a channel |
| `indrava ai-tools transcribe` | Transcribe an audio or video file |
| `indrava ai-tools translate` | Translate a post into one or more languages |

### analytics

| Command | What it does |
| --- | --- |
| `indrava analytics audience <id>` | A channel's audience by age, gender, country, city and language |
| `indrava analytics best-time` | The weekdays and hours whose posts did best in a period |
| `indrava analytics breakdowns` | Hashtags, post types, lengths, hooks, authors, frequency and rates of a period |
| `indrava analytics channel <id>` | One channel's own platform numbers for its last 7, 30 or 90 days |
| `indrava analytics channels` | Daily numbers per channel for a period |
| `indrava analytics export` | Export one analytics table as CSV, Markdown or an Excel workbook |
| `indrava analytics lookup` | The numbers of one post, found by its link |
| `indrava analytics overview` | Totals for a period, with change against the period before |
| `indrava analytics sync-external` | Read posts made outside Indrava and the audience split now |
| `indrava analytics tags` | Performance per tag in a period |
| `indrava analytics top-posts` | The best-performing posts of a period |

### analyticsPrefs

| Command | What it does |
| --- | --- |
| `indrava analytics-prefs takeaways` | The weekly score and suggestions of each channel |

### approvals

| Command | What it does |
| --- | --- |
| `indrava approvals decide <post-id>` | Approve or reject a post that is awaiting approval |
| `indrava approvals decide-many` | Approve or reject up to 100 posts at once |
| `indrava approvals list` | List approval requests (pending ones unless `status` says otherwise) |
| `indrava approvals request-many` | Submit up to 100 drafts for approval in one call |
| `indrava approvals submit <post-id>` | Submit a draft: for approval, or straight to the calendar when none is needed |
| `indrava approvals withdraw <post-id>` | Take a post back from approval: it becomes a draft again |

### automations

| Command | What it does |
| --- | --- |
| `indrava automations contacts` | People who gave an address in an automation flow |
| `indrava automations delete-published <id>` | Delete a published post at the platform (the post stays in Indrava) |
| `indrava automations edit-published <id>` | Edit the text of a published post at the platform |
| `indrava automations follow-ups` | Quotes, reposts and plugs still to go out in a time range |
| `indrava automations history` | Automation run history across rules, filtered by rule, status and dates |
| `indrava automations list` | List automation rules |
| `indrava automations numbers` | Per rule: triggered, sent, answered, failed, link clicks and each flow step |
| `indrava automations post-ranking` | Posts ranked by how many automation runs they brought |
| `indrava automations remove <id>` | Delete an automation rule and its run history |
| `indrava automations runs <rule-id>` | A rule's 50 newest runs: what it did, or why it could not |
| `indrava automations save` | Create an automation rule, or with `id` change one |

### bio

| Command | What it does |
| --- | --- |
| `indrava bio list` | List link-in-bio pages with their public addresses |
| `indrava bio stats <id>` | Views, clicks and click-through of a bio page |

### broadcasts

| Command | What it does |
| --- | --- |
| `indrava broadcasts export` | Export broadcast groups and saved messages |
| `indrava broadcasts groups change <id>` | Add partners to a group or remove some |
| `indrava broadcasts groups list` | List broadcast groups |
| `indrava broadcasts groups members <id>` | Set a group's partners |
| `indrava broadcasts groups remove <id>` | Delete a broadcast group |
| `indrava broadcasts groups save` | Create or update a broadcast group |
| `indrava broadcasts import` | Import broadcast groups and saved messages from JSON |
| `indrava broadcasts messages get <id>` | Get a saved broadcast message |
| `indrava broadcasts messages list` | List saved broadcast messages |
| `indrava broadcasts messages remove <id>` | Delete a saved broadcast message |
| `indrava broadcasts messages restore <id>` | Restore an earlier version of a saved message |
| `indrava broadcasts messages save` | Create or update a saved broadcast message |
| `indrava broadcasts messages versions <id>` | List a saved message's versions |
| `indrava broadcasts partners export` | Export broadcast partners |
| `indrava broadcasts partners import` | Import broadcast partners from CSV or JSON |
| `indrava broadcasts partners list` | List broadcast partners |
| `indrava broadcasts partners remove <id>` | Delete a broadcast partner |
| `indrava broadcasts partners save` | Create or update a broadcast partner |
| `indrava broadcasts partners test <id>` | Send a test message to one partner |
| `indrava broadcasts posts delete-all <post-id>` | Delete the message from every partner's server |
| `indrava broadcasts posts edit-all <post-id>` | Edit the message in every partner's server |
| `indrava broadcasts posts retry-failed <post-id>` | Resend to the partners that failed |
| `indrava broadcasts preview` | Preview a broadcast for one partner |
| `indrava broadcasts sends list` | List what each partner received |
| `indrava broadcasts settings get` | Broadcast settings |
| `indrava broadcasts settings save` | Change broadcast settings |
| `indrava broadcasts webhooks add` | Add webhooks to a partner or a group |
| `indrava broadcasts webhooks list` | List extra broadcast webhooks |
| `indrava broadcasts webhooks remove <id>` | Delete an extra broadcast webhook |
| `indrava broadcasts webhooks test <id>` | Send a test message to one extra webhook |
| `indrava broadcasts webhooks update <id>` | Change an extra broadcast webhook |

### bulk

| Command | What it does |
| --- | --- |
| `indrava bulk export` | Export the plan as a CSV |
| `indrava bulk import` | Import many posts from a CSV or a list of rows |
| `indrava bulk template` | Download the CSV template for bulk import |

### channels

| Command | What it does |
| --- | --- |
| `indrava channels connect` | Connect a channel with credential fields |
| `indrava channels disable <id>` | Pause a channel |
| `indrava channels enable <id>` | Resume a paused channel |
| `indrava channels field-options <channel-id>` | List the choices of a live settings field |
| `indrava channels get <id>` | Get one channel with its platform's rules |
| `indrava channels impact <id>` | What removing or pausing a channel touches |
| `indrava channels list` | List connected channels |
| `indrava channels providers` | List the platforms Indrava can post to |
| `indrava channels remove <id>` | Remove a channel |
| `indrava channels rename <id>` | Give a channel a display name of your own |
| `indrava channels set-preferences <id>` | Save a channel's own preferences |
| `indrava channels update-credentials <id>` | Replace the credentials of a channel that connects with fields |

### channelSets

| Command | What it does |
| --- | --- |
| `indrava channel-sets list` | List channel sets |
| `indrava channel-sets remove <id>` | Delete a channel set |
| `indrava channel-sets save` | Create or update a channel set |

### clients

| Command | What it does |
| --- | --- |
| `indrava clients list` | List clients |

### comments

| Command | What it does |
| --- | --- |
| `indrava comments add <post-id>` | Comment on a post, or on a passage of it, or suggest an edit |
| `indrava comments edit <id>` | Edit your own comment |
| `indrava comments list <post-id>` | List a post's comments |
| `indrava comments remove <id>` | Delete your own comment (or any, for those who manage the workspace) |
| `indrava comments reply <id>` | Reply to a comment |
| `indrava comments resolve <id>` | Settle or reopen a comment thread |
| `indrava comments suggestion <id>` | Accept or reject a suggested edit |

### competitors

| Command | What it does |
| --- | --- |
| `indrava competitors add` | Follow a public account as a competitor |
| `indrava competitors list` | List the followed competitors with their numbers |

### connections

| Command | What it does |
| --- | --- |
| `indrava connections complete` | Finish an OAuth connection after the sign-in |
| `indrava connections invite-link create` | Create a one-hour link that lets someone without an account connect a channel |
| `indrava connections invite-link list` | List the connect links that still work |
| `indrava connections invite-link revoke <id>` | Stop a connect link from working |
| `indrava connections reconnect <channel-id>` | Get a hosted link that signs a channel in again |
| `indrava connections start` | Get the sign-in URL that connects a channel on an OAuth platform |
| `indrava connections status <channel-id>` | Live state of a channel's connection |

### designs

| Command | What it does |
| --- | --- |
| `indrava designs render` | Render a template into library images |
| `indrava designs render-status <id>` | Get the state of a render |
| `indrava designs templates list` | List design templates |

### embed

| Command | What it does |
| --- | --- |
| `indrava embed tenants add-member <external-id>` | Add a member to a tenant workspace |
| `indrava embed tenants branding <external-id>` | Get a tenant workspace's branding and connect-page options |
| `indrava embed tenants channels <external-id>` | List a tenant workspace's channels |
| `indrava embed tenants connect-url <external-id>` | Get a one-hour link where your customer connects a channel |
| `indrava embed tenants create` | Create (or update) a workspace for one of your customers |
| `indrava embed tenants credits <external-id>` | Read a tenant workspace's AI credit balance |
| `indrava embed tenants list` | List the workspaces you created for your customers |
| `indrava embed tenants members <external-id>` | List the members of a tenant workspace |
| `indrava embed tenants plan <external-id>` | Get the plan a tenant workspace runs |
| `indrava embed tenants remove <external-id>` | Delete a tenant workspace and everything in it |
| `indrava embed tenants remove-channel <external-id> <channel-id>` | Disconnect one of a tenant workspace's channels |
| `indrava embed tenants remove-member <external-id> <user-id>` | Remove a member from a tenant workspace |
| `indrava embed tenants rotate-key <external-id>` | Replace a tenant workspace's API key |
| `indrava embed tenants set-branding <external-id>` | Set a tenant workspace's branding and connect-page options |
| `indrava embed tenants set-member-role <external-id> <user-id>` | Change a member's role in a tenant workspace |
| `indrava embed tenants set-plan <external-id>` | Choose the plan of one tenant workspace |

### feeds

| Command | What it does |
| --- | --- |
| `indrava feeds articles <id>` | List the articles a feed has listed |
| `indrava feeds list` | List feeds |
| `indrava feeds preview` | Read the newest items of a feed address without saving anything |
| `indrava feeds remove <id>` | Delete a feed |
| `indrava feeds save` | Create or update a feed that turns new items into posts |
| `indrava feeds sync <id>` | Read a feed now |

### ideas

| Command | What it does |
| --- | --- |
| `indrava ideas create` | Save an idea |
| `indrava ideas list` | List the ideas library |

### inbox

| Command | What it does |
| --- | --- |
| `indrava inbox answer <id>` | Edit or delete (text null) our answer to a review |
| `indrava inbox assign` | Hand conversations to a member, or to nobody |
| `indrava inbox label-many` | Put a label on conversations, or take it off |
| `indrava inbox labels list` | List the inbox labels, with how many conversations each holds |
| `indrava inbox list` | List inbox conversations, latest activity first |
| `indrava inbox moderate` | Hide, unhide, delete, like or block the author of comments, at the platform |
| `indrava inbox reply <id>` | Reply to the person's latest message, as the channel: in public, as a private message, or as the answer to a review |
| `indrava inbox reviews` | List reviews, newest first |
| `indrava inbox saved-replies list` | List the workspace's saved replies |
| `indrava inbox set-state` | Mark conversations done, reopen them, or snooze them until a time |
| `indrava inbox thread <id>` | One conversation with its messages |

### inboxIntel

| Command | What it does |
| --- | --- |
| `indrava inbox-intel stats` | Inbox numbers: volume, reply times, SLA breaches, sentiment, comment score |

### info

| Command | What it does |
| --- | --- |
| `indrava info me` | Who this key or token is: workspace, scopes, plan and timezone |
| `indrava info post-analytics <id>` | The latest numbers of one post, per channel |

### limits

| Command | What it does |
| --- | --- |
| `indrava limits channel <id>` | What a channel's platform allows and how much is used |

### links

| Command | What it does |
| --- | --- |
| `indrava links create` | Create a short link that is not tied to a post |
| `indrava links list` | List short links with their clicks, newest first |
| `indrava links remove <id>` | Delete a short link |
| `indrava links stats` | Clicks per day and referrer, for one link or all of them |

### lookup

| Command | What it does |
| --- | --- |
| `indrava lookup profile` | Look up the public profile of any account |

### media

| Command | What it does |
| --- | --- |
| `indrava media get <id>` | Get one file of the media library |
| `indrava media import-url` | Add a file to the media library from a public URL |
| `indrava media list` | List the media library |
| `indrava media remove <id>` | Delete a file |
| `indrava media update <id>` | Rename a file or set its alt text |

### mediaJobs

| Command | What it does |
| --- | --- |
| `indrava media-jobs adjust <id>` | Convert a file to fit a platform's media limits |
| `indrava media-jobs clip <id>` | Cut short clips out of a video |
| `indrava media-jobs clips <id>` | List the clip jobs of a video |
| `indrava media-jobs clips-from-url` | Import a video file from a link and cut clips from it |
| `indrava media-jobs edit-video` | Edit videos into a new video |
| `indrava media-jobs job <id>` | Get an editing job |
| `indrava media-jobs set-thumbnail <id>` | Choose a video's preview picture |
| `indrava media-jobs slideshow` | Make a video of several pictures |
| `indrava media-jobs status <id>` | Get the processing state of a file |

### mediaOrganise

| Command | What it does |
| --- | --- |
| `indrava media-organise files move` | Move files into a folder |
| `indrava media-organise files used-by <id>` | List what uses a media file |
| `indrava media-organise folders create` | Create a media folder |
| `indrava media-organise folders list` | List the media library's folders |
| `indrava media-organise folders remove <id>` | Delete a media folder |
| `indrava media-organise folders update <id>` | Rename a media folder or move it under another |
| `indrava media-organise labels apply` | Add or remove a label on several files |
| `indrava media-organise labels list` | List the media library's labels |
| `indrava media-organise labels remove <id>` | Delete a media label |
| `indrava media-organise labels save` | Create or update a media label |

### members

| Command | What it does |
| --- | --- |
| `indrava members list` | List the workspace's members |

### mentions

| Command | What it does |
| --- | --- |
| `indrava mentions search <channel-id>` | Search accounts to mention from a channel |

### notifications

| Command | What it does |
| --- | --- |
| `indrava notifications clear` | Clear every notification |
| `indrava notifications feed` | List notifications |
| `indrava notifications mark-read` | Mark every notification as read |

### pause

| Command | What it does |
| --- | --- |
| `indrava pause get` | Where publishing is paused |
| `indrava pause pause` | Pause all publishing for the workspace or one client |
| `indrava pause resume` | Resume publishing, and say what happens to posts whose time passed |

### postHistory

| Command | What it does |
| --- | --- |
| `indrava post-history activity <post-id>` | List what happened to a post |
| `indrava post-history trash list` | List the deleted posts still in the trash |
| `indrava post-history trash purge <id>` | Delete a post from the trash for good |
| `indrava post-history trash restore <id>` | Restore a post from the trash |
| `indrava post-history versions list <post-id>` | List the earlier versions of a post |
| `indrava post-history versions restore <post-id> <id>` | Restore an earlier version of a post |

### postNotes

| Command | What it does |
| --- | --- |
| `indrava post-notes get <id>` | Get a post's title, private notes and UTM values |
| `indrava post-notes save <id>` | Set a post's title, private notes and UTM values |

### postRules

| Command | What it does |
| --- | --- |
| `indrava post-rules get` | Get the workspace's post rules and custom fields |
| `indrava post-rules set-values <post-id>` | Set the custom fields of a post |

### posts

| Command | What it does |
| --- | --- |
| `indrava posts bulk` | Create or update up to 100 posts in one call |
| `indrava posts copy <id>` | Copy a post to other clients as drafts |
| `indrava posts count` | Count the posts a list filter matches |
| `indrava posts export` | Export the posts a list filter matches as CSV |
| `indrava posts get <id>` | Get one post |
| `indrava posts list` | List posts |
| `indrava posts patch <id>` | Change a post's time, status, settings or attachments |
| `indrava posts remove <id>` | Move a post to the trash, or remove it from some of its channels |
| `indrava posts reschedule <id>` | Move a draft, scheduled or waiting post to another time |
| `indrava posts retry <id>` | Retry the failed channels of a post |
| `indrava posts save` | Create or update a post |
| `indrava posts set-remote <id>` | Record the link of a published post the platform returned none for |
| `indrava posts validate` | Check a post against each channel's rules without saving it |

### postStats

| Command | What it does |
| --- | --- |
| `indrava post-stats get <post-id>` | One post's numbers over time |

### postTags

| Command | What it does |
| --- | --- |
| `indrava post-tags add <tag-id>` | Add a tag to many posts, whatever their status |

### queue

| Command | What it does |
| --- | --- |
| `indrava queue best-times` | Best times to post on a channel |
| `indrava queue categories` | Categories (tags) used by posting times, with their pause state |
| `indrava queue duplicate <channel-id>` | Copy a posting time to other weekdays |
| `indrava queue move <channel-id>` | Move a queued post to the top or the bottom of its channel's queue |
| `indrava queue order <channel-id>` | The queued posts of a channel in order |
| `indrava queue pause-category` | Pause or resume a category: its posting times are skipped while paused |
| `indrava queue recommend <channel-id>` | Use the recommended times as a channel's posting times |
| `indrava queue set-goal` | Set a channel's weekly posting goal |
| `indrava queue set-zone <channel-id>` | Set the timezone a channel's posting times are read in |
| `indrava queue shuffle <channel-id>` | Shuffle a channel's queued posts across their existing times |
| `indrava queue status` | Queue status: goals, streaks and queue length per channel |

### recurring

| Command | What it does |
| --- | --- |
| `indrava recurring create` | Start a recurring series |
| `indrava recurring list` | List recurring series |
| `indrava recurring remove <id>` | Skip the next occurrence, end a series, or delete it |
| `indrava recurring update <id>` | Change a series' rule and content |

### reports

| Command | What it does |
| --- | --- |
| `indrava reports generate <id>` | Generate a report now |
| `indrava reports list` | List client reports |
| `indrava reports runs` | List generated reports, newest first |

### reviewLinks

| Command | What it does |
| --- | --- |
| `indrava review-links create` | Create a share link for a post, or for a client's posts awaiting approval |
| `indrava review-links list` | List share links, newest first |
| `indrava review-links revoke <id>` | Revoke a share link |

### setTemplates

| Command | What it does |
| --- | --- |
| `indrava set-templates list` | List the content each channel set starts a new post with |
| `indrava set-templates save` | Store or replace the starting content of a channel set |

### signatures

| Command | What it does |
| --- | --- |
| `indrava signatures list` | List signatures |
| `indrava signatures remove <id>` | Delete a signature |
| `indrava signatures save` | Create or update a signature |

### slots

| Command | What it does |
| --- | --- |
| `indrava slots enqueue <post-id>` | Schedule a post at the next free slot of each of its channels |
| `indrava slots list` | List posting slots |
| `indrava slots preview` | Preview the next free slots per channel |
| `indrava slots set <channel-id>` | Replace the posting slots of a channel |

### snippets

| Command | What it does |
| --- | --- |
| `indrava snippets list` | List snippets |
| `indrava snippets remove <id>` | Delete a snippet |
| `indrava snippets save` | Create or update a snippet |

### tags

| Command | What it does |
| --- | --- |
| `indrava tags list` | List tags |
| `indrava tags remove <id>` | Delete a tag |
| `indrava tags save` | Create or update a tag |

### tasks

| Command | What it does |
| --- | --- |
| `indrava tasks assign-many` | Give a teammate the same task on up to 100 posts |
| `indrava tasks create <post-id>` | Give a teammate a task on a post |
| `indrava tasks for-post <post-id>` | List the tasks on a post |
| `indrava tasks remove <id>` | Delete a task |
| `indrava tasks update <id>` | Change a task, or mark it done |

### usage

| Command | What it does |
| --- | --- |
| `indrava usage get` | The workspace's plan and what it has used of each limit |

### watermarks

| Command | What it does |
| --- | --- |
| `indrava watermarks apply <id>` | Make a watermarked copy of a picture or video |
| `indrava watermarks list` | List the saved watermarks |

### webhooks

| Command | What it does |
| --- | --- |
| `indrava webhooks create` | Add a webhook endpoint |
| `indrava webhooks deliveries <id>` | The delivery log of a webhook endpoint |
| `indrava webhooks get <id>` | Get one webhook endpoint |
| `indrava webhooks list` | List the workspace's webhook endpoints |
| `indrava webhooks redeliver <id> <delivery-id>` | Send a delivery again |
| `indrava webhooks remove <id>` | Delete a webhook endpoint |
| `indrava webhooks rotate-secret <id>` | Make a new signing secret |
| `indrava webhooks test <id>` | Send a test event to a webhook endpoint |
| `indrava webhooks update <id>` | Change a webhook endpoint |

<!-- commands:end -->

## Use from an AI agent

[`SKILL.md`](SKILL.md) is a Claude skill that teaches an agent to use this command safely
(drafts first, `--json`, idempotency keys). For MCP clients see
[indrava-mcp](https://github.com/IndravaPosting/indrava-mcp); more skills in
[indrava-skills](https://github.com/IndravaPosting/indrava-skills).

## Develop

```sh
npm install
npm test         # builds, then runs unit tests and a run against a local stub server
npm run readme   # refresh the command reference above
```

Docs: <https://indrava.forumulate.com>. MIT licensed.
