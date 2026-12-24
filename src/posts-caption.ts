// `indrava posts caption <post>`: each channel's caption as plain text, ready to paste. For
// TikTok's inbox mode, which carries the video and no caption: a projection of GET /posts/{id}.
import { UsageError } from "#/args-error.ts";
import type { Caption } from "#/posts-caption-args.ts";
import { api } from "#/session.ts";

type Part = { text: string };
export type CaptionPost = {
  parts: Part[];
  targets: {
    channelId: string;
    status: string;
    parts?: Part[] | null;
    /** The text as it went out, once the video is in the inbox. */
    inboxCaption?: string | null;
  }[];
};
export type CaptionChannel = {
  id: string;
  provider: string;
  name?: string | null;
  handle?: string | null;
};

const bare = (s: string) => s.toLowerCase().replace(/^@/, "");

/** Does the word name this channel: its id (or 8 or more characters of it), platform, handle or name. */
const named = (c: CaptionChannel, word: string) =>
  c.id === word ||
  (word.length >= 8 && c.id.startsWith(word.toLowerCase())) ||
  [c.provider, c.handle ?? "", c.name ?? ""].some((v) => v && bare(v) === bare(word));

/** The post's captions, one per channel; `words` keeps the channels they name. */
export function captions(post: CaptionPost, channels: CaptionChannel[], words: string[]) {
  const all = post.targets.map((t) => {
    const c = channels.find((x) => x.id === t.channelId);
    return {
      channelId: t.channelId,
      provider: c?.provider ?? null,
      handle: c?.handle ?? c?.name ?? null,
      status: t.status,
      // the first part is the caption; later parts are comments or thread replies
      caption: t.inboxCaption ?? (t.parts ?? post.parts)[0]?.text ?? "",
    };
  });
  if (!words.length) return all;
  const fits = (t: (typeof all)[number], word: string) =>
    named({ id: t.channelId, provider: t.provider ?? "", handle: t.handle }, word);
  for (const w of words)
    if (!all.some((t) => fits(t, w))) throw new UsageError(`This post has no channel "${w}"`);
  return all.filter((t) => words.some((w) => fits(t, w)));
}

export async function postsCaption(cmd: Caption, apiUrl: string) {
  const [post, channels] = await Promise.all([
    api<CaptionPost>(apiUrl, "GET", `/posts/${encodeURIComponent(cmd.id)}`),
    api<CaptionChannel[]>(apiUrl, "GET", "/channels"),
  ]);
  const data = captions(post, channels, cmd.channels);
  return {
    data,
    // one channel: the caption alone, so it can be piped to the clipboard
    lines:
      data.length === 1
        ? [data[0]?.caption ?? ""]
        : data.flatMap((t) => [
            `# ${[t.provider, t.handle].filter(Boolean).join(" ") || t.channelId}`,
            t.caption,
            "",
          ]),
  };
}
