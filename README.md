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

### access

| Command | What it does |
| --- | --- |
| `indrava access assign <user-id>` | Give a member a role and the own-posts-only switch |
| `indrava access for-channel <id>` | Who can use one channel |
| `indrava access overview` | Get the workspace's access overlay |
| `indrava access remove-role <id>` | Delete a custom role |
| `indrava access save-role` | Create or update a custom role |
| `indrava access set-channel <user-id> <channel-id>` | Set one member's level on one channel |

### advocacy

| Command | What it does |
| --- | --- |
| `indrava advocacy advocate-add` | Add advocates by email |
| `indrava advocacy advocate-add-member` | Add a workspace member as an advocate |
| `indrava advocacy advocate-invite <id>` | Mail an advocate their link again |
| `indrava advocacy advocate-link <id>` | Get an advocate's personal link |
| `indrava advocacy advocate-remove <id>` | Remove an advocate |
| `indrava advocacy advocate-report <advocate-id>` | One advocate's advocacy figures |
| `indrava advocacy advocate-revoke <id>` | Withdraw an advocate's links |
| `indrava advocacy advocates` | List a programme's advocates |
| `indrava advocacy advocate-update <id>` | Change an advocate |
| `indrava advocacy feed-run <program-id>` | Read the programme's feed now |
| `indrava advocacy from-post` | Make a draft story from a post |
| `indrava advocacy leaderboard` | Advocacy leaderboard: points, shares and clicks per advocate |
| `indrava advocacy program-remove <id>` | Delete an advocacy programme |
| `indrava advocacy programs` | List advocacy programmes |
| `indrava advocacy program-save` | Create or update an advocacy programme |
| `indrava advocacy report` | Advocacy report of a programme |
| `indrava advocacy report-csv` | Advocacy report as CSV |
| `indrava advocacy schedule <story-id>` | Schedule a story to the caller's own channels |
| `indrava advocacy stories` | List advocacy stories |
| `indrava advocacy story-remove <id>` | Delete a story |
| `indrava advocacy story-save` | Create or update an advocacy story (a draft until published) |
| `indrava advocacy story-status <id>` | Publish, archive or reopen a story |
| `indrava advocacy suggestion-decide <id>` | Accept or decline a suggestion |
| `indrava advocacy suggestions` | List advocates' story suggestions |
| `indrava advocacy topic-remove <id>` | Delete a topic |
| `indrava advocacy topics` | List a programme's topics |
| `indrava advocacy topic-save` | Create or rename a topic |

### agent

| Command | What it does |
| --- | --- |
| `indrava agent ask` | Ask Indrava's assistant to draft or plan posts |

### ai

| Command | What it does |
| --- | --- |
| `indrava ai check` | Check a post before it is scheduled |
| `indrava ai disclosure` | List where each platform takes an AI-generated declaration |
| `indrava ai draft` | Write a post for each channel, in each channel's voice |
| `indrava ai generation` | List the image and video generators and the credits left |
| `indrava ai image` | Generate an image into the media library |
| `indrava ai rewrite` | Rewrite a post with a named action |
| `indrava ai split` | Cut a long text into thread parts that fit a channel |
| `indrava ai status` | Get whether AI is available and this month's use |
| `indrava ai video-start` | Start generating a video into the media library |
| `indrava ai video-status <id>` | Get the state of a video generation |
| `indrava ai voice get` | Get the brand voice |
| `indrava ai voice regenerate` | Learn the voice again from the best posts and the examples |
| `indrava ai voice save` | Set the brand voice |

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

### aiWriting

| Command | What it does |
| --- | --- |
| `indrava ai-writing autofill get <channel-id>` | Get a channel's AI queue filler |
| `indrava ai-writing autofill run <channel-id>` | Fill a channel's next empty slot, or its week, now |
| `indrava ai-writing autofill set <channel-id>` | Set a channel's AI queue filler |
| `indrava ai-writing batch` | Write one draft per topic for a channel |
| `indrava ai-writing catalogue` | List the built-in writing styles, prompt categories, prompts and commands |
| `indrava ai-writing command` | Apply a free instruction to a post or a selection |
| `indrava ai-writing extract file` | Read the text of a document, audio or video file |
| `indrava ai-writing extract url` | Read the text of a web page or YouTube video |
| `indrava ai-writing hooks check` | Judge a post's opening line |
| `indrava ai-writing hooks run` | Write thread ideas, opening hooks, a rewritten hook, a story version or endings |
| `indrava ai-writing instructions list` | List standing instructions |
| `indrava ai-writing instructions set` | Set a standing instruction for a command |
| `indrava ai-writing own-key get` | Get the workspace's own AI model |
| `indrava ai-writing own-key remove` | Stop using the workspace's own AI model |
| `indrava ai-writing own-key save` | Use the workspace's own AI model |
| `indrava ai-writing predict` | Predict a draft's engagement on a channel |
| `indrava ai-writing prompts list` | List saved prompts |
| `indrava ai-writing prompts remove <id>` | Delete a saved prompt |
| `indrava ai-writing prompts save` | Save a prompt |
| `indrava ai-writing save-drafts` | Save generated texts as drafts |
| `indrava ai-writing spintax` | Rewrite a post as spintax |
| `indrava ai-writing strategy drafts` | Write a first batch of drafts: one per category per channel |
| `indrava ai-writing strategy propose` | Propose platforms, content categories and a weekly schedule |
| `indrava ai-writing translate` | Translate a post into several languages |
| `indrava ai-writing versions` | Write 3 to 5 scored versions of a post per channel |
| `indrava ai-writing voice-learning feedback` | Record an edit to, or rejection of, an AI text |
| `indrava ai-writing voice-learning from-posts` | Queue learning the voice from past posts |
| `indrava ai-writing voice-learning from-posts-now` | Learn the voice from past posts now |
| `indrava ai-writing voice-learning from-website` | Learn voice, audience and products from a web page |

### analytics

| Command | What it does |
| --- | --- |
| `indrava analytics all-posts` | Every post of a period, made in Indrava or found on the platform |
| `indrava analytics audience <id>` | A channel's audience by age, gender, country, city and language |
| `indrava analytics best-time` | The weekdays and hours whose posts did best in a period |
| `indrava analytics breakdowns` | Hashtags, post types, lengths, hooks, authors, frequency and rates of a period |
| `indrava analytics channel <id>` | One channel's own platform numbers for its last 7, 30 or 90 days |
| `indrava analytics channels` | Daily numbers per channel for a period |
| `indrava analytics export` | Export one analytics table as CSV, Markdown or an Excel workbook |
| `indrava analytics lookup` | The numbers of one post, found by its link |
| `indrava analytics overview` | Totals for a period, with change against the period before |
| `indrava analytics platforms` | List the platforms that report numbers |
| `indrava analytics posts-latest` | The latest numbers of many posts, per channel |
| `indrava analytics post-totals` | Latest totals of each post published in the last 90 days |
| `indrava analytics report` | Everything a client report needs for one period |
| `indrava analytics sync-external` | Read posts made outside Indrava and the audience split now |
| `indrava analytics sync-status` | When the numbers were last read and when the next reads run |
| `indrava analytics tags` | Performance per tag in a period |
| `indrava analytics top-posts` | The best-performing posts of a period |

### analyticsPrefs

| Command | What it does |
| --- | --- |
| `indrava analytics-prefs add-annotation` | Add a note to the charts on one day |
| `indrava analytics-prefs annotations` | Chart notes of a period |
| `indrava analytics-prefs goals` | List the workspace's metric goals |
| `indrava analytics-prefs metric-set` | The analytics tiles and columns the caller chose |
| `indrava analytics-prefs refresh-takeaway <channel-id>` | Score one channel's week again now |
| `indrava analytics-prefs remove-annotation <id>` | Delete a chart note |
| `indrava analytics-prefs remove-goal <metric>` | Remove the goal of one metric |
| `indrava analytics-prefs save-metric-set` | Choose the analytics tiles and columns to show |
| `indrava analytics-prefs set-goal` | Set the goal of one metric |
| `indrava analytics-prefs takeaways` | The weekly score and suggestions of each channel |

### approvals

| Command | What it does |
| --- | --- |
| `indrava approvals decide <post-id>` | Approve or reject a post that is awaiting approval |
| `indrava approvals decide-many` | Approve or reject up to 100 posts at once |
| `indrava approvals list` | List approval requests (pending ones unless `status` says otherwise) |
| `indrava approvals record-elsewhere` | Record an approval given outside Indrava |
| `indrava approvals request-many` | Submit up to 100 drafts for approval in one call |
| `indrava approvals settings get` | Get the approval workflow of the workspace or one client |
| `indrava approvals settings set` | Set the approval workflow of the workspace or one client |
| `indrava approvals submit <post-id>` | Submit a draft: for approval, or straight to the calendar when none is needed |
| `indrava approvals withdraw <post-id>` | Take a post back from approval: it becomes a draft again |
| `indrava approvals workflows list` | List named approval workflows |
| `indrava approvals workflows remove <id>` | Delete a named approval workflow |
| `indrava approvals workflows save` | Create or replace a named approval workflow |

### audit

| Command | What it does |
| --- | --- |
| `indrava audit actions` | List the actions the audit trail records |
| `indrava audit list` | List the workspace's audit trail |

### automations

| Command | What it does |
| --- | --- |
| `indrava automations comment-providers` | Platforms comment rules work on |
| `indrava automations contacts` | People who gave an address in an automation flow |
| `indrava automations contacts-csv` | Flow contacts as CSV |
| `indrava automations defaults` | Rules each channel's new posts join by default |
| `indrava automations delete-published <id>` | Delete a published post at the platform (the post stays in Indrava) |
| `indrava automations edit-published <id>` | Edit the text of a published post at the platform |
| `indrava automations follow-ups` | Quotes, reposts and plugs still to go out in a time range |
| `indrava automations for-post <post-id>` | The rules a post can be picked for |
| `indrava automations history` | Automation run history across rules, filtered by rule, status and dates |
| `indrava automations jobs-for-post <post-id>` | A post's timed automation jobs |
| `indrava automations list` | List automation rules |
| `indrava automations numbers` | Per rule: triggered, sent, answered, failed, link clicks and each flow step |
| `indrava automations pick <rule-id>` | Pick a post for a rule, or take it out |
| `indrava automations post-ranking` | Posts ranked by how many automation runs they brought |
| `indrava automations recap <rule-id>` | A direct-message campaign's recap |
| `indrava automations remove <id>` | Delete an automation rule and its run history |
| `indrava automations reorder` | Set the order rules see a message in |
| `indrava automations repost-providers` | Platforms a repost action works on |
| `indrava automations runs <rule-id>` | A rule's 50 newest runs: what it did, or why it could not |
| `indrava automations save` | Create an automation rule, or with `id` change one |
| `indrava automations save-rule` | Create a rule-builder rule, or with `id` change one |
| `indrava automations set-defaults <channel-id>` | Set the rules a channel's new posts join |
| `indrava automations templates` | Ready-made rule structures |
| `indrava automations test` | Try a comment rule without saving it |
| `indrava automations usage` | Automatic answers used this month |

### billing

| Command | What it does |
| --- | --- |
| `indrava billing invoices` | List the workspace's invoices |
| `indrava billing preview` | Preview the next invoice after a plan change |
| `indrava billing retention` | The discount offered in place of cancelling |
| `indrava billing status` | The workspace's plan, usage of each limit and the plans on offer |

### bio

| Command | What it does |
| --- | --- |
| `indrava bio clone <id>` | Copy a page under a new address |
| `indrava bio import-linktree` | Read a public Linktree page into a draft |
| `indrava bio import-posts` | Add a channel's last 50 posts to the grid |
| `indrava bio list` | List link-in-bio pages with their public addresses |
| `indrava bio post-links <post-id>` | A post's links in the page grid |
| `indrava bio preview` | Render an unsaved page as HTML |
| `indrava bio remove <id>` | Delete a link-in-bio page |
| `indrava bio remove-signup <id>` | Delete one sign-up |
| `indrava bio save` | Create or replace a link-in-bio page |
| `indrava bio set-post-links <post-id>` | Put a post in the page grid with its links |
| `indrava bio signups <id>` | List the addresses left in a page's sign-up form |
| `indrava bio signups-csv <id>` | A page's sign-ups as CSV |
| `indrava bio stats <id>` | Views, clicks and click-through of a bio page |
| `indrava bio stats-csv <id>` | A page's numbers as CSV |

### board

| Command | What it does |
| --- | --- |
| `indrava board assign` | Assign posts to a member |
| `indrava board assignments` | Stage and assignee of posts |
| `indrava board free-slots <channel-id>` | Next free posting times of a channel |
| `indrava board grid <channel-id>` | A channel's feed grid |
| `indrava board set-stage` | Move posts to a stage |
| `indrava board stage-remove <id>` | Delete a board stage |
| `indrava board stage-reorder` | Reorder the board's stages |
| `indrava board stages` | List the board's stages |
| `indrava board stage-save` | Create or rename a board stage |

### branding

| Command | What it does |
| --- | --- |
| `indrava branding clear` | Clear the white-label brand |
| `indrava branding get` | The brand the app shows the caller |
| `indrava branding save` | Save the white-label brand |
| `indrava branding settings` | The stored white-label brand |

### brandKit

| Command | What it does |
| --- | --- |
| `indrava brand-kit get` | The brand kit templates are filled with |
| `indrava brand-kit reset` | Reset the brand kit |
| `indrava brand-kit save` | Save the brand kit |

### broadcasts

| Command | What it does |
| --- | --- |
| `indrava broadcasts campaigns history <campaign-id>` | What went out under a broadcast campaign, per partner |
| `indrava broadcasts campaigns list` | List broadcast campaigns |
| `indrava broadcasts campaigns remove <id>` | Delete a broadcast campaign |
| `indrava broadcasts campaigns save` | Create a broadcast campaign, or change one with `id` |
| `indrava broadcasts export` | Export broadcast groups and saved messages |
| `indrava broadcasts groups change <id>` | Add partners to a group or remove some |
| `indrava broadcasts groups list` | List broadcast groups |
| `indrava broadcasts groups members <id>` | Set a group's partners |
| `indrava broadcasts groups patch <id>` | Change some fields of a broadcast group |
| `indrava broadcasts groups remove <id>` | Delete a broadcast group |
| `indrava broadcasts groups save` | Create or update a broadcast group |
| `indrava broadcasts import` | Import broadcast groups and saved messages from JSON |
| `indrava broadcasts messages get <id>` | Get a saved broadcast message |
| `indrava broadcasts messages list` | List saved broadcast messages |
| `indrava broadcasts messages remove <id>` | Delete a saved broadcast message |
| `indrava broadcasts messages restore <id>` | Restore an earlier version of a saved message |
| `indrava broadcasts messages save` | Create or update a saved broadcast message |
| `indrava broadcasts messages versions <id>` | List a saved message's versions |
| `indrava broadcasts partners bulk` | Change the same fields on many broadcast partners |
| `indrava broadcasts partners check` | Check partner webhooks without posting |
| `indrava broadcasts partners export` | Export broadcast partners |
| `indrava broadcasts partners import` | Import broadcast partners from CSV or JSON |
| `indrava broadcasts partners list` | List broadcast partners |
| `indrava broadcasts partners patch <id>` | Change some fields of a broadcast partner |
| `indrava broadcasts partners remove <id>` | Delete a broadcast partner |
| `indrava broadcasts partners save` | Create or update a broadcast partner |
| `indrava broadcasts partners test <id>` | Send a test message to one partner |
| `indrava broadcasts posts delete-all <post-id>` | Delete the message from every partner's server |
| `indrava broadcasts posts edit-all <post-id>` | Edit the message in every partner's server |
| `indrava broadcasts posts retry-failed <post-id>` | Resend to the partners that failed |
| `indrava broadcasts preview` | Preview a broadcast for one partner |
| `indrava broadcasts sends list` | List what each partner received |
| `indrava broadcasts send-test` | Send a group's broadcast to its test webhook |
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
| `indrava bulk create-row` | Import one row |
| `indrava bulk export` | Export the plan as a CSV |
| `indrava bulk import` | Import many posts from a CSV or a list of rows |
| `indrava bulk links` | Read the title and description of many addresses |
| `indrava bulk pinterest` | Send one pin to many boards |
| `indrava bulk template` | Download the CSV template for bulk import |
| `indrava bulk validate` | Check import rows without creating anything |

### campaigns

| Command | What it does |
| --- | --- |
| `indrava campaigns attach <campaign-id>` | Add posts to a campaign |
| `indrava campaigns detach <campaign-id>` | Take posts out of a campaign |
| `indrava campaigns for-posts` | Campaigns of some posts |
| `indrava campaigns get <id>` | Get a campaign with its numbers |
| `indrava campaigns insights <id>` | Write a campaign's summary with AI |
| `indrava campaigns list` | List campaigns |
| `indrava campaigns remove <id>` | Delete a campaign |
| `indrava campaigns save` | Create or update a campaign |
| `indrava campaigns share <id>` | Make a public link to a campaign |
| `indrava campaigns unshare <id>` | Withdraw a campaign's public link |

### channelMove

| Command | What it does |
| --- | --- |
| `indrava channel-move move` | Move channels, with their logins and history, to another workspace you manage |
| `indrava channel-move options` | The workspaces these channels can move to, and the channels that go with them |
| `indrava channel-move workspace` | Create a workspace you administer, to move channels into |

### channels

| Command | What it does |
| --- | --- |
| `indrava channels connect` | Connect a channel with credential fields |
| `indrava channels disable <id>` | Pause a channel |
| `indrava channels enable <id>` | Resume a paused channel |
| `indrava channels field-options <channel-id>` | List the choices of the live settings fields |
| `indrava channels field-options-query <channel-id>` | List the choices of a live settings field, the form's values in the body |
| `indrava channels get <id>` | Get one channel with its platform's rules |
| `indrava channels impact <id>` | What removing or pausing a channel touches |
| `indrava channels list` | List connected channels |
| `indrava channels providers` | List the platforms Indrava can post to |
| `indrava channels remove <id>` | Remove a channel |
| `indrava channels rename <id>` | Rename a channel or set the post settings its posts start with |
| `indrava channels set-preferences <id>` | Save a channel's own preferences |
| `indrava channels set-private <id>` | Make a channel private to the caller, or release it |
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
| `indrava clients assign` | Move channels and posts to a client, or to none with `clientId: null` |
| `indrava clients list` | List clients |
| `indrava clients members list` | List members limited to some clients |
| `indrava clients members set <user-id>` | Limit a member to some clients |
| `indrava clients remove <id>` | Delete a client; its channels and posts stay, without a client |
| `indrava clients save` | Create a client, or rename one with `id` |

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
| `indrava competitors detail <id>` | One competitor in detail |
| `indrava competitors list` | List the followed competitors with their numbers |
| `indrava competitors networks` | List networks whose accounts can be followed |
| `indrava competitors refresh <id>` | Read a competitor's numbers now |
| `indrava competitors remove <id>` | Stop following a competitor |
| `indrava competitors star <id>` | Star or unstar a competitor |

### compose

| Command | What it does |
| --- | --- |
| `indrava compose link-card` | Get a public page's link card |
| `indrava compose media-problems` | Check attached media against each channel |
| `indrava compose stagger <post-id>` | Spread a scheduled post over its channels |

### composePrefs

| Command | What it does |
| --- | --- |
| `indrava compose-prefs channel-defaults` | List each channel's default post settings |
| `indrava compose-prefs finishers` | List saved closing posts |
| `indrava compose-prefs get` | Get the caller's composer preferences |
| `indrava compose-prefs remove-finisher <id>` | Delete a closing post |
| `indrava compose-prefs save-channel-default <channel-id>` | Replace a channel's default post settings |
| `indrava compose-prefs save-finisher` | Create or update a closing post |
| `indrava compose-prefs set` | Change the caller's composer preferences |
| `indrava compose-prefs set-undo` | Set how long publish-now waits so it can be undone |

### connections

| Command | What it does |
| --- | --- |
| `indrava connections client <provider>` | The workspace's own app for a platform |
| `indrava connections complete` | Finish an OAuth connection after the sign-in |
| `indrava connections invite-link create` | Create a link that lets someone without an account connect a channel |
| `indrava connections invite-link get <id>` | Whether a connect link was used, and the channels it connected |
| `indrava connections invite-link list` | List the connect links that still work |
| `indrava connections invite-link revoke <id>` | Stop a connect link from working |
| `indrava connections reconnect <channel-id>` | Get a hosted link that signs a channel in again |
| `indrava connections set-client <provider>` | Use the workspace's own app for a platform |
| `indrava connections start` | Get the sign-in URL that connects a channel on an OAuth platform |
| `indrava connections status <channel-id>` | Live state of a channel's connection |

### contacts

| Command | What it does |
| --- | --- |
| `indrava contacts add-note <id>` | Add a note to a contact |
| `indrava contacts export-csv` | Contacts as CSV |
| `indrava contacts get <id>` | One contact's profile |
| `indrava contacts list` | List contacts |
| `indrava contacts lists create` | Create a contact list |
| `indrava contacts lists list` | List contact lists |
| `indrava contacts lists members <id>` | Add contacts to a hand-made list, or take them off |
| `indrava contacts lists rebuild <id>` | Refill a list that fills itself |
| `indrava contacts lists remove <id>` | Delete a contact list |
| `indrava contacts merge <id>` | Merge another contact into this one |
| `indrava contacts total` | How many contacts there are |
| `indrava contacts update <id>` | Change a contact |

### designs

| Command | What it does |
| --- | --- |
| `indrava designs carousel` | Write carousels with AI and lay them out |
| `indrava designs fill <template-id>` | Fill a template with the brand kit and inputs |
| `indrava designs from-link` | Read a web page as card material |
| `indrava designs from-post` | Read a post on X, Bluesky or Mastodon as card material |
| `indrava designs get <id>` | Get one design with its document |
| `indrava designs list` | List designs |
| `indrava designs missing-media` | Which of these media files no longer exist |
| `indrava designs remove <id>` | Delete a design |
| `indrava designs render` | Render a template into library images |
| `indrava designs render-status <id>` | Get the state of a render |
| `indrava designs save` | Create or update a design |
| `indrava designs templates list` | List design templates |
| `indrava designs templates remove <id>` | Delete a workspace template |
| `indrava designs templates save` | Save a page of a design as a workspace template |

### destinations

| Command | What it does |
| --- | --- |
| `indrava destinations create` | Add a chat destination |
| `indrava destinations kinds` | List the kinds of news a destination can take |
| `indrava destinations list` | List chat destinations for notifications |
| `indrava destinations remove <id>` | Delete a chat destination |
| `indrava destinations test` | Send a test message to a chat destination |
| `indrava destinations update <id>` | Rename a chat destination, change its kinds or switch it |

### developers

| Command | What it does |
| --- | --- |
| `indrava developers info` | API facts: base URL, scopes and app events |

### drips

| Command | What it does |
| --- | --- |
| `indrava drips approve <id>` | Schedule a drip run's posts |
| `indrava drips discard <id>` | Discard a drip run |
| `indrava drips edit-run <id>` | Edit a drip run in review |
| `indrava drips remove-template <id>` | Delete a drip template |
| `indrava drips runs` | List drip runs |
| `indrava drips save-template` | Create or update a drip template |
| `indrava drips shape` | Preview the dates a drip template gives |
| `indrava drips start` | Start a drip from a page |
| `indrava drips templates` | List drip templates |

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

### evergreen

| Command | What it does |
| --- | --- |
| `indrava evergreen fills` | List which channels fill empty slots from the pool |
| `indrava evergreen list` | List the evergreen pool |
| `indrava evergreen mark <post-id>` | Mark a post evergreen |
| `indrava evergreen propose` | Suggest the evergreen post for a slot |
| `indrava evergreen recycle <post-id>` | Schedule a fresh copy of an evergreen post |
| `indrava evergreen set-fill <channel-id>` | Turn evergreen slot filling on or off for a channel |
| `indrava evergreen unmark <post-id>` | Take a post out of the evergreen pool |
| `indrava evergreen upcoming` | What will probably go out between two dates |
| `indrava evergreen update <post-id>` | Change one evergreen post's limits |

### feeds

| Command | What it does |
| --- | --- |
| `indrava feeds articles <id>` | List the articles a feed has listed |
| `indrava feeds backlog <id>` | Post a feed's newest items now |
| `indrava feeds discover` | Find the feeds a site announces |
| `indrava feeds import-opml` | Create feeds from an OPML file |
| `indrava feeds list` | List feeds |
| `indrava feeds preview` | Read the newest items of a feed address without saving anything |
| `indrava feeds remove <id>` | Delete a feed |
| `indrava feeds remove-articles <id>` | Forget articles a feed listed |
| `indrava feeds save` | Create or update a feed that turns new items into posts |
| `indrava feeds schedule-articles <id>` | Turn picked articles into posts or list items |
| `indrava feeds sync <id>` | Read a feed now |

### flags

| Command | What it does |
| --- | --- |
| `indrava flags get` | Get the feature flags on for this workspace |

### ga

| Command | What it does |
| --- | --- |
| `indrava ga disconnect` | Disconnect Google Analytics |
| `indrava ga properties` | List the Google Analytics properties the connected account can read |
| `indrava ga select` | Pick the Google Analytics property reports read |
| `indrava ga status` | Whether Google Analytics is connected, and to which property |

### handoff

| Command | What it does |
| --- | --- |
| `indrava handoff channels` | List Reminder channels and who is asked to post |
| `indrava handoff set-recipients <channel-id>` | Set who is asked to post for a Reminder channel |
| `indrava handoff status <post-id>` | Where a post's Reminder hand-offs stand |

### home

| Command | What it does |
| --- | --- |
| `indrava home team` | Count the workspace's members and open invitations |

### ideas

| Command | What it does |
| --- | --- |
| `indrava ideas create` | Save an idea |
| `indrava ideas group-remove <id>` | Delete an idea group |
| `indrava ideas groups` | List idea groups |
| `indrava ideas group-save` | Create or rename an idea group |
| `indrava ideas list` | List the ideas library |
| `indrava ideas remove <id>` | Delete an idea |
| `indrava ideas update <id>` | Change an idea |
| `indrava ideas use <id>` | Mark an idea used or unused |

### inbox

| Command | What it does |
| --- | --- |
| `indrava inbox answer <id>` | Edit or delete (text null) our answer to a review |
| `indrava inbox assign` | Hand conversations to a member, or to nobody |
| `indrava inbox assign-many` | Assign many conversations |
| `indrava inbox channels` | The channels the inbox reads |
| `indrava inbox ids-under-post <post-id>` | Ids of the conversations under one of our posts |
| `indrava inbox label-many` | Put a label on conversations, or take it off |
| `indrava inbox labels list` | List the inbox labels, with how many conversations each holds |
| `indrava inbox labels remove <id>` | Delete a label |
| `indrava inbox labels save` | Create a label, or with `id` change one |
| `indrava inbox labels volume` | Conversations labelled since a date, per label |
| `indrava inbox list` | List inbox conversations, latest activity first |
| `indrava inbox moderate` | Hide, unhide, delete, like or block the author of comments, at the platform |
| `indrava inbox notes add <conversation-id>` | Add an internal note to a conversation |
| `indrava inbox notes remove <id>` | Delete an internal note |
| `indrava inbox posts` | Our published posts that have conversations |
| `indrava inbox reply <id>` | Reply to the person's latest message, as the channel: in public, as a private message, or as the answer to a review |
| `indrava inbox reviews` | List reviews, newest first |
| `indrava inbox saved-replies fill <id>` | A saved reply filled for a conversation |
| `indrava inbox saved-replies list` | List the workspace's saved replies |
| `indrava inbox saved-replies remove <id>` | Delete a saved reply |
| `indrava inbox saved-replies save` | Create a saved reply, or with `id` change one |
| `indrava inbox save-many` | Bookmark or unbookmark conversations |
| `indrava inbox set-case <id>` | Open or change a conversation's case |
| `indrava inbox set-read` | Mark conversations read or unread |
| `indrava inbox set-state` | Mark conversations done, reopen them, or snooze them until a time |
| `indrava inbox set-state-many` | Mark many conversations done, open or snoozed |
| `indrava inbox suggest <id>` | Draft a reply to a conversation with AI |
| `indrava inbox thread <id>` | One conversation with its messages |

### inboxIntel

| Command | What it does |
| --- | --- |
| `indrava inbox-intel auto-log` | What the AI answered or handed over on its own |
| `indrava inbox-intel briefing` | The inbox's last day in numbers |
| `indrava inbox-intel edit-draft <id>` | Rework a typed reply with AI |
| `indrava inbox-intel hours list` | Business hours, per channel |
| `indrava inbox-intel hours remove <channel-id>` | Remove a channel's business hours |
| `indrava inbox-intel hours save <channel-id>` | Set a channel's business hours |
| `indrava inbox-intel insights <id>` | What is known about a conversation |
| `indrava inbox-intel routing list` | Inbox routing rules, in order |
| `indrava inbox-intel routing save` | Replace the inbox routing rules |
| `indrava inbox-intel set-signal <id> <message-id>` | Correct the reading of a message |
| `indrava inbox-intel settings get` | The inbox's settings |
| `indrava inbox-intel settings save` | Change the inbox's settings |
| `indrava inbox-intel stats` | Inbox numbers: volume, reply times, SLA breaches, sentiment, comment score |
| `indrava inbox-intel stats-csv` | Inbox numbers as CSV |
| `indrava inbox-intel suggest <id>` | Suggest a reply in the workspace's voice, from its knowledge base |
| `indrava inbox-intel summary <id>` | Summarise a long conversation |
| `indrava inbox-intel teams list` | Inbox teams and their members |
| `indrava inbox-intel teams remove <id>` | Delete an inbox team |
| `indrava inbox-intel teams save` | Create a team, or with `id` change one |
| `indrava inbox-intel themes` | Group a period's comments into topics |
| `indrava inbox-intel translate <id> <message-id>` | Translate one incoming message |

### info

| Command | What it does |
| --- | --- |
| `indrava info me` | Who this key or token is: workspace, scopes, plan and timezone |
| `indrava info post-analytics <id>` | The latest numbers of one post, per channel |

### knowledge

| Command | What it does |
| --- | --- |
| `indrava knowledge add-faq` | Add a question and answer |
| `indrava knowledge add-file` | Add a TXT, MD or DOCX file |
| `indrava knowledge add-rule` | Add a guidance or escalation rule |
| `indrava knowledge add-site` | Add a web page, read now and every week |
| `indrava knowledge ask` | Try the knowledge base on a question |
| `indrava knowledge get <id>` | Get one knowledge entry with its text |
| `indrava knowledge list` | List the AI knowledge base |
| `indrava knowledge refresh <id>` | Read a website entry again |
| `indrava knowledge remove <id>` | Delete a knowledge entry |
| `indrava knowledge update <id>` | Rewrite a question or rule |

### limits

| Command | What it does |
| --- | --- |
| `indrava limits channel <id>` | What a channel's platform allows and how much is used |

### links

| Command | What it does |
| --- | --- |
| `indrava links add-domain` | Claim a custom short-link domain |
| `indrava links connect-shortener` | Connect a shortener account |
| `indrava links create` | Create a short link that is not tied to a post |
| `indrava links list` | List short links with their clicks, newest first |
| `indrava links remove <id>` | Delete a short link |
| `indrava links remove-domain <host>` | Remove a custom short-link domain or its claim |
| `indrava links remove-shortener <id>` | Disconnect a shortener |
| `indrava links set-channel-shortener <channel-id>` | Choose the shortener one channel's links go through |
| `indrava links set-channel-utm <channel-id>` | Set or clear one channel's UTM template |
| `indrava links settings` | Link settings: shortening, UTM templates, shorteners and custom domains |
| `indrava links shortener-domains` | List the branded domains a shortener token can use |
| `indrava links shorteners` | List connected shorteners (Bitly, Rebrandly, Dub, Short.io) |
| `indrava links stats` | Clicks per day and referrer, for one link or all of them |
| `indrava links update-settings` | Change the workspace's link settings |
| `indrava links verify-domain <host>` | Verify a claimed domain by its DNS records |

### listening

| Command | What it does |
| --- | --- |
| `indrava listening act-hit <id>` | Reply to, like or repost a hit |
| `indrava listening act-post <id>` | Reply to, like, repost or skip a watched post |
| `indrava listening add-account <list-id>` | Add an account to a watch list |
| `indrava listening draft-hit <id>` | Draft a reply to a hit |
| `indrava listening draft-post <id>` | Draft a reply to a watched post |
| `indrava listening feed` | The engagement feed |
| `indrava listening hits` | List listening hits |
| `indrava listening hit-to-inbox <id>` | Move a hit to the inbox |
| `indrava listening lists` | List watch lists |
| `indrava listening networks` | List the networks listening can search |
| `indrava listening queries` | List saved listening searches |
| `indrava listening refresh-feed` | Refresh the engagement feed |
| `indrava listening remove-account <id>` | Remove an account from its watch list |
| `indrava listening remove-list <id>` | Delete a watch list |
| `indrava listening remove-query <id>` | Delete a saved search |
| `indrava listening run-query <id>` | Run a saved search now |
| `indrava listening save-list` | Create or update a watch list |
| `indrava listening save-query` | Create or update a saved listening search |
| `indrava listening set-account <id>` | Mark a watched account as key |
| `indrava listening set-hit-state` | Set the state of hits |
| `indrava listening volume` | Mention volume per day |

### lists

| Command | What it does |
| --- | --- |
| `indrava lists add-items <id>` | Add posts to a content list |
| `indrava lists export-csv <id>` | Export a content list as CSV |
| `indrava lists items <id>` | List a content list's items |
| `indrava lists list` | List content lists |
| `indrava lists remove <id>` | Delete a content list and its items |
| `indrava lists remove-item <item-id>` | Delete one item of a content list |
| `indrava lists reorder <id>` | Reorder a content list |
| `indrava lists save` | Create or update a content list |
| `indrava lists update-item <item-id>` | Change one item of a content list |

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
| `indrava media usage` | Storage used and allowed |

### mediaJobs

| Command | What it does |
| --- | --- |
| `indrava media-jobs active` | Files with work under way or failed |
| `indrava media-jobs adjust <id>` | Convert a file to fit a platform's media limits |
| `indrava media-jobs clip <id>` | Cut short clips out of a video |
| `indrava media-jobs clips <id>` | List the clip jobs of a video |
| `indrava media-jobs clips-from-url` | Import a video file from a link and cut clips from it |
| `indrava media-jobs edit-video` | Edit videos into a new video |
| `indrava media-jobs job <id>` | Get an editing job |
| `indrava media-jobs jobs` | List the newest editing jobs |
| `indrava media-jobs set-thumbnail <id>` | Choose a video's preview picture |
| `indrava media-jobs slideshow` | Make a video of several pictures |
| `indrava media-jobs status <id>` | Get the processing state of a file |

### mediaOrganise

| Command | What it does |
| --- | --- |
| `indrava media-organise files move` | Move files into a folder |
| `indrava media-organise files set-meta <id>` | Star a file, or set its note, caption, credit, source or expiry |
| `indrava media-organise files used-by <id>` | List what uses a media file |
| `indrava media-organise folders clone <id>` | Copy a folder to another client |
| `indrava media-organise folders create` | Create a media folder |
| `indrava media-organise folders list` | List the media library's folders |
| `indrava media-organise folders remove <id>` | Delete a media folder |
| `indrava media-organise folders update <id>` | Rename a media folder or move it under another |
| `indrava media-organise labels apply` | Add or remove a label on several files |
| `indrava media-organise labels list` | List the media library's labels |
| `indrava media-organise labels remove <id>` | Delete a media label |
| `indrava media-organise labels save` | Create or update a media label |

### mediaSubmit

| Command | What it does |
| --- | --- |
| `indrava media-submit create` | Make an upload link for contributors |
| `indrava media-submit list` | List upload links for contributors |
| `indrava media-submit revoke <id>` | Switch off an upload link |

### members

| Command | What it does |
| --- | --- |
| `indrava members handles` | Short handles for members without a name |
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
| `indrava notifications get` | Get the caller's email alerts |
| `indrava notifications mark-read` | Mark every notification as read |
| `indrava notifications matrix` | Get the caller's notification matrix |
| `indrava notifications set-alert <kind>` | Switch one email alert for the caller |
| `indrava notifications set-route <kind>` | Set one row of the caller's notification matrix |
| `indrava notifications unread` | Count the caller's unread notifications |

### pause

| Command | What it does |
| --- | --- |
| `indrava pause get` | Where publishing is paused |
| `indrava pause pause` | Pause all publishing for the workspace or one client |
| `indrava pause resume` | Resume publishing, and say what happens to posts whose time passed |

### planning

| Command | What it does |
| --- | --- |
| `indrava planning calendar-add` | Subscribe to an external calendar (iCal) |
| `indrava planning calendar-refresh <id>` | Fetch a calendar again now |
| `indrava planning calendar-remove <id>` | Unsubscribe from a calendar |
| `indrava planning calendars` | List subscribed external calendars |
| `indrava planning calendar-update <id>` | Rename, recolour or hide a calendar |
| `indrava planning events` | Calendar events besides posts |
| `indrava planning holidays` | Holiday countries shown on the calendar |
| `indrava planning holidays-set` | Choose holiday countries |
| `indrava planning media-used` | Which media files posts already use |
| `indrava planning note-remove <id>` | Delete a calendar note |
| `indrava planning note-save` | Create or update a calendar note |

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

### postRepost

| Command | What it does |
| --- | --- |
| `indrava post-repost repost <id> <target-id>` | Post a published Instagram reel again with a new cover |

### postRules

| Command | What it does |
| --- | --- |
| `indrava post-rules get` | Get the workspace's post rules and custom fields |
| `indrava post-rules remove-field <id>` | Delete a custom post field |
| `indrava post-rules save` | Set the workspace's post rules |
| `indrava post-rules save-field` | Create or update a custom post field |
| `indrava post-rules set-values <post-id>` | Set the custom fields of a post |

### posts

| Command | What it does |
| --- | --- |
| `indrava posts attempts <id> <target-id>` | The publish attempts of one channel of a post |
| `indrava posts bulk` | Create or update up to 100 posts in one call |
| `indrava posts copy <id>` | Copy a post to other clients as drafts |
| `indrava posts count` | Count the posts a list filter matches |
| `indrava posts export` | Export the posts a list filter matches as CSV |
| `indrava posts get <id>` | Get one post |
| `indrava posts list` | List posts |
| `indrava posts patch <id>` | Change a post's time, status, settings or attachments |
| `indrava posts preview <id>` | How each channel will show a post |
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
| `indrava post-tags remove <tag-id>` | Take a tag off many posts, whatever their status |

### preferences

| Command | What it does |
| --- | --- |
| `indrava preferences get` | Get the caller's own display and quiet-hour choices |
| `indrava preferences set` | Set the caller's own timezone and clock |
| `indrava preferences set-language` | Set the caller's interface language |
| `indrava preferences set-notify` | Set the caller's quiet hours and mail switch |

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
| `indrava queue zones` | Time zones of the channels' queues |

### recurring

| Command | What it does |
| --- | --- |
| `indrava recurring create` | Start a recurring series |
| `indrava recurring list` | List recurring series |
| `indrava recurring next` | Preview the next occurrences of each series |
| `indrava recurring remove <id>` | Skip the next occurrence, end a series, or delete it |
| `indrava recurring update <id>` | Change a series' rule and content |

### reports

| Command | What it does |
| --- | --- |
| `indrava reports blocks-of <id>` | Get a report's layout as blocks |
| `indrava reports file-make <run-id>` | Make a PPTX or XLSX of a run |
| `indrava reports file-remove <id>` | Delete a generated report file |
| `indrava reports files` | List generated report files |
| `indrava reports from-prompt` | Draft a report layout from a sentence |
| `indrava reports generate <id>` | Generate a report now |
| `indrava reports list` | List client reports |
| `indrava reports remove <id>` | Delete a report |
| `indrava reports revoke <run-id>` | Withdraw a run's public link |
| `indrava reports runs` | List generated reports, newest first |
| `indrava reports save` | Create or update a report |
| `indrava reports share <run-id>` | Make a public link to a run |
| `indrava reports summarise <id>` | Draft the takeaways of a report |
| `indrava reports template-remove <id>` | Delete a saved template |
| `indrava reports templates` | List report templates |
| `indrava reports template-save` | Save a layout as a template |
| `indrava reports test-send <id>` | Mail the report to yourself |

### research

| Command | What it does |
| --- | --- |
| `indrava research headline` | Check how a headline shows in search results |
| `indrava research topic` | Research a topic's keywords, questions and hashtags |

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

### settings

| Command | What it does |
| --- | --- |
| `indrava settings get` | Get the workspace's scheduling settings |
| `indrava settings update` | Change the workspace's scheduling settings |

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

### stock

| Command | What it does |
| --- | --- |
| `indrava stock attach` | Import a stock result into the library |
| `indrava stock search` | Search stock media |
| `indrava stock sources` | List stock media sources |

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
| `indrava tasks waiting` | What is waiting for the caller |

### ugc

| Command | What it does |
| --- | --- |
| `indrava ugc find` | Find public Instagram posts to reuse |
| `indrava ugc save` | Save a public post's media to the library |

### usage

| Command | What it does |
| --- | --- |
| `indrava usage credits` | The workspace's X credits balance and what one X post costs |
| `indrava usage get` | The workspace's plan and what it has used of each limit |

### views

| Command | What it does |
| --- | --- |
| `indrava views list` | List saved views |
| `indrava views remove <id>` | Delete a saved view |
| `indrava views save` | Create or update a saved view |

### watermarks

| Command | What it does |
| --- | --- |
| `indrava watermarks apply <id>` | Make a watermarked copy of a picture or video |
| `indrava watermarks assign <channel-id>` | Set which watermark a channel stamps automatically |
| `indrava watermarks list` | List the saved watermarks |
| `indrava watermarks remove <id>` | Delete a watermark |
| `indrava watermarks save` | Create or update a watermark |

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

### workspaceDeletion

| Command | What it does |
| --- | --- |
| `indrava workspace-deletion get` | Whether the workspace is scheduled for deletion |

### xCredits

| Command | What it does |
| --- | --- |
| `indrava x-credits status` | X credits: balance, prices and the latest entries |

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
