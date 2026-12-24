import { OPERATIONS, type OperationId } from "#/operations.ts";

/** Operations --wait goes with (besides posts create|schedule|publish). */
export const WAITS = new Set<OperationId>(["posts.save", "posts.retry"]);
export const WAIT_HINT =
  "--wait, --wait-inbox and --timeout go with posts create|save|schedule|publish|retry; for a post that exists: indrava posts watch <id>";

export const ACTIONS = {
  create: "draft",
  schedule: "schedule",
  publish: "now",
  preview: "now",
} as const;
/** Friendlier names for operations whose own name says less. */
export const ALIASES: Record<string, OperationId> = {
  whoami: "info.me",
  "members count": "home.team",
  "members invitations": "members.invitations.list",
  "members invite-link create": "members.inviteLinks.create",
  "members invite-link list": "members.inviteLinks.list",
  "members invite-link get": "members.inviteLinks.get",
  "members invite-link revoke": "members.inviteLinks.revoke",
  "members invite-link rotate": "members.inviteLinks.rotate",
  "members invite-links": "members.inviteLinks.list",
  "members join-requests": "members.joinRequests.list",
  "keys request-scopes": "info.requestScopes",
  "keys request-scope": "info.requestScopes",
  "keys list": "developers.keys.list",
  "keys create": "developers.keys.create",
  "keys decide-scopes": "developers.keys.decideScopes",
  "keys revoke": "developers.keys.revoke",
  usage: "usage.get",
  "posts delete": "posts.remove",
  "posts enqueue": "slots.enqueue",
  "posts submit": "approvals.submit",
  "links domain setup": "links.domainSetup",
  "links domains setup": "links.domainSetup",
  // without --cloudflare-token it becomes linkDns.domainConnect
  "links domain dns": "linkDns.cloudflare",
  "links domains dns": "linkDns.cloudflare",
  "analytics post": "info.postAnalytics",
  "channels show": "channels.get",
  "channels defaults": "channels.rename",
  "channels options": "channels.fieldOptionsQuery",
  "clients create": "clients.save",
  // reached with -f/--data only: with --text it is the command of its own below
  "posts create": "posts.save",
  "posts status": "posts.get",
  "posts approve": "approvals.decide",
  "codes list": "broadcasts.codes.list",
  "codes get": "broadcasts.codes.get",
  "codes revoke": "broadcasts.codes.revoke",
  "codes extend": "broadcasts.codes.extend",
  "codes export": "broadcasts.codes.export",
  "codes leaderboard": "broadcasts.codes.leaderboard",
  "codes deactivate": "broadcasts.codes.deactivate",
  "codes seasons": "broadcasts.codes.seasons",
  "codes seasons set": "broadcasts.codes.saveSeasons",
  "broadcasts groups": "broadcasts.groups.list",
  "broadcasts partners": "broadcasts.partners.list",
  "broadcasts check": "broadcasts.partners.check",
  "campaigns list": "broadcasts.campaigns.list",
  "campaigns create": "broadcasts.campaigns.save",
  "campaigns results": "broadcasts.campaigns.history",
  "announcements list": "postAnnouncements.list",
  "announcements add": "postAnnouncements.create",
  "announcements update": "postAnnouncements.update",
  "announcements remove": "postAnnouncements.remove",
  "announcements test": "postAnnouncements.test",
  "announcements render": "postAnnouncements.render",
  "announcements emoji-pack": "postAnnouncements.emojiPack",
};
/** Input a short name implies. */
export const PRESETS: Record<string, Record<string, unknown>> = {
  "posts approve": { decision: "approved" },
};
/** Operations whose own `dryRun` previews on the server: --dry-run asks them instead. */
export const SERVER_DRY_RUN = new Set<OperationId>([
  "clients.assign",
  "channelSets.save",
  "bulk.import",
  "postAnnouncements.test",
  "posts.patch",
  "posts.patchMany",
  "members.invite",
  "members.inviteLinks.create",
  "broadcasts.posts.retryFailed",
]);
/** Short flag names for input fields. */
export const RENAMED: Record<string, string> = {
  group: "groupId",
  channels: "channelIds",
  "cloudflare-token": "apiToken",
};
/** Flags of `codes ...` that name a field of the operation. */
export const CODE_FLAGS: Record<string, string> = {
  post: "postId",
  file: "fileName",
  ends: "endsAt",
};
/** --platform names people type for links domain setup. */
export const PLATFORMS: Record<string, string> = {
  "cloudflare-worker": "cloudflare",
  next: "nextjs",
};

export const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
export const camel = (s: string) => s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
export const pathParams = (id: OperationId) =>
  [...OPERATIONS[id].path.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string);

/** Every operation as a command line: `posts get <id>`, with its summary. */
export const COMMANDS = (Object.keys(OPERATIONS) as OperationId[]).map((id) => ({
  id,
  command: [...id.split(".").map(kebab), ...pathParams(id).map((p) => `<${kebab(p)}>`)].join(" "),
  summary: OPERATIONS[id].summary,
}));
