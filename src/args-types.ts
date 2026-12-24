import type { When } from "@indrava/sdk";
import type { Broadcast, Resend, Unsend } from "#/broadcast-args.ts";
import type { Edits } from "#/broadcast-edits-args.ts";
import type { Stages } from "#/broadcast-stages-args.ts";
import type { CampaignCmd } from "#/campaign-args.ts";
import type { CodesTool } from "#/codes-args.ts";
import type { CodesPrograms } from "#/codes-programs-args.ts";
import type { OperationId } from "#/operations.ts";
import type { PartnerRoles } from "#/partner-roles-args.ts";
import type { Caption } from "#/posts-caption-args.ts";
import type { PostsChannels } from "#/posts-channels-args.ts";

// dryRun: print the request a write would send instead of sending it
// yes: --yes, skips the confirmation of a publish to many (or "all") channels
export type Common = { json: boolean; apiUrl?: string; dryRun?: boolean; yes?: boolean };
export type SetupLinks = {
  name: "setup links";
  firstComment: boolean;
  delay?: number;
  shorten: boolean;
  utmSource?: string;
  utmMedium?: string;
  channels: string[];
  domain?: string;
};
export type Command = Common &
  (
    | { name: "logout" | "commands" | "version" | "doctor" }
    | SetupLinks
    // topic: the words before --help (`media upload`), empty for the whole usage
    | { name: "help"; topic?: string }
    // one API operation; `data` is the --data value, still to be read (text, @file or -)
    | {
        name: "call";
        id: OperationId;
        input: Record<string, unknown>;
        data?: string;
        // --client: a client's name, turned into `clientId` before the call
        clientName?: string;
        // "channels defaults": the --set values join the channel's current defaults
        mergeDefaults?: boolean;
        // posts save / posts retry --wait
        wait?: Wait;
        // posts reschedule|patch --at in local time: becomes scheduledAt once the zone is known
        when?: When;
        // links domain setup --write: the snippets go to this file
        write?: string;
        // channels list --fields: the columns (and the keys kept with --json)
        fields?: string[];
      }
    | { name: "connect"; provider: string; clientName?: string; expiresIn?: number }
    // channels connect: sign-in URL, typed fields (--field key=value) or, with invite, a link
    | {
        name: "channels connect";
        provider: string;
        invite: boolean;
        open: boolean;
        fields: Record<string, string>;
        clientName?: string;
        expiresIn?: number;
        // with invite: the set (id or name) the connected channel joins, and the channel
        // whose post template it starts with
        addToSet?: string;
        templateFrom?: string;
      }
    // channel-sets add|remove <set> <channel…> (channel-sets.ts)
    | {
        name: "channel-sets";
        // template: the set's default template (shown, or set with templateFrom, file or clear);
        // announce: `channels` holds destination ids (or "none") for the set, or for a client
        // delete: the whole set; `confirm`: asked as `remove <set>` without a channel, so it asks
        verb: "add" | "remove" | "delete" | "template" | "announce";
        confirm?: boolean;
        set: string;
        channels: string[];
        templateFrom?: string;
        applyToScheduled: boolean;
        file?: string;
        provider?: string;
        clear?: boolean;
        client?: boolean;
      }
    // cache: a file sent before (same sha256) is not sent again
    | { name: "media upload"; file: string; cache: boolean }
    | { name: "analytics overview"; from: string; to: string }
    | {
        name: "posts import";
        file: string;
        every?: string;
        at?: string;
        start?: string;
        mode?: string;
        format?: string;
        timezone?: string;
        dryRun: boolean;
        batchKey?: string;
        allowDuplicate?: boolean;
      }
    | { name: "login"; key: boolean }
    // one file that plans, previews, sends, edits and exports a partner broadcast
    | (Broadcast & { name: "broadcast"; wait: Wait })
    | (Unsend & { name: "posts unsend" })
    | (Edits & { name: "broadcast edits" })
    | (Stages & { name: "broadcast stages" })
    | (Caption & { name: "posts caption" })
    | (Resend & { name: "posts resend" })
    | PostsChannels
    | CodesTool
    | CodesPrograms
    | PartnerRoles
    | CampaignCmd
    | { name: "posts watch"; id: string; wait: Wait }
    | { name: "posts list"; status: string[]; limit?: number; table?: boolean }
    | {
        name: "posts save";
        action: "draft" | "schedule" | "now";
        // posts preview: a dry run on the server, a row per channel
        preview?: boolean;
        text: string[];
        channels: string[];
        media: string[];
        at?: string;
        // --at without an offset: resolved in --timezone or the workspace's zone
        when?: When;
        idempotencyKey?: string;
        // --data: the body the flags go over
        data?: string;
        wait?: Wait;
        // --print-body: the body as sent, on stderr
        printBody?: boolean;
        // --text-only: validation leaves the media out
        textOnly?: boolean;
        // --skip-blocked: channels that cannot take the post are left out (POST /posts skipBlocked)
        skipBlocked?: boolean;
      }
  );
/** --wait: how long, and whether a channel waiting in the platform's inbox counts as done. */
export type Wait = { inbox: boolean; timeout: number };
