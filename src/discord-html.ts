// A Discord message drawn as a web page, and that page as a picture through an installed Chrome.
import { execFileSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { UsageError } from "#/args-error.ts";

type Embed = {
  title?: string;
  description?: string;
  url?: string;
  color?: number | string;
  author?: { name?: string; icon_url?: string };
  footer?: { text?: string; icon_url?: string };
  timestamp?: string;
  image?: { url?: string };
  thumbnail?: { url?: string };
  fields?: { name: string; value: string; inline?: boolean }[];
};
/** A component of Discord's: a card's parts, or a classic message's button rows. */
type Component = {
  type: number;
  content?: string;
  label?: string;
  url?: string;
  disabled?: boolean;
  emoji?: { id?: string; name?: string };
  accent_color?: number;
  spoiler?: boolean;
  divider?: boolean;
  spacing?: number;
  components?: Component[];
  accessory?: Component;
  media?: { url: string };
  file?: { url: string };
  items?: {
    media?: { url: string };
    description?: string;
    spoiler?: boolean;
    label?: string;
    expanded?: boolean;
    components?: Component[];
  }[];
};
export type File = { url: string; video: boolean; picture: boolean; name: string };
export type Shown = {
  /** the message exactly as Discord gets it */
  message: {
    flags?: number;
    content?: string;
    username?: string;
    avatar_url?: string;
    embeds?: Embed[];
    components?: Component[];
    attachments?: { id: number; filename: string }[];
    poll?: {
      question: { text?: string };
      answers: { poll_media: { text?: string; emoji?: { id?: string; name?: string } } }[];
    };
  };
  /** the part's files, in order */
  media?: File[];
};

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// only web and local files: a message must not smuggle a script address into the page
const src = (u: unknown) => (/^(https?|file):/.test(String(u)) ? esc(u) : "");
const picture = (u: unknown, cls: string) =>
  src(u) ? `<img class="${cls}" src="${src(u)}" alt="">` : "";

const custom = (id: string, name = "") =>
  `<img class="emoji" alt=":${esc(name)}:" src="https://cdn.discordapp.com/emojis/${esc(id)}.webp?size=48">`;
const when = (at: Date, style = "f") => {
  const say = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en", o).format(at);
  if (style === "R") {
    const s = Math.round((+at - Date.now()) / 1000);
    const [unit, size] = (
      [
        ["day", 86_400],
        ["hour", 3600],
        ["minute", 60],
      ] as const
    ).find(([, n]) => Math.abs(s) >= n) ?? ["second", 1];
    return new Intl.RelativeTimeFormat("en").format(Math.round(s / size), unit);
  }
  const of: Record<string, Intl.DateTimeFormatOptions> = {
    t: { timeStyle: "short" },
    T: { timeStyle: "medium" },
    d: { dateStyle: "short" },
    D: { dateStyle: "long" },
    F: { dateStyle: "full", timeStyle: "short" },
    s: { dateStyle: "short", timeStyle: "short" },
    S: { dateStyle: "short", timeStyle: "medium" },
  };
  return say(of[style] ?? { dateStyle: "long", timeStyle: "short" });
};

/** Discord's markdown, as far as messages use it, over escaped text. */
export function markdown(text: string): string {
  // code shows as it is: it is taken out first and put back last
  const code: string[] = [];
  const keep = (html: string) => `\uE000${code.push(html) - 1}\uE000`;
  const quote = (s: string) => `<blockquote>${s}</blockquote>`;
  return esc(text.replaceAll("\uE000", ""))
    .replace(/```(?:[\w+-]+\n)?\n?([\s\S]+?)```\n?/g, (_, c) => keep(`<pre>${c}</pre>`))
    .replace(/`([^`\n]+)`/g, (_, c) => keep(`<code>${c}</code>`))
    .replace(/&#60;a?:(\w+):(\d+)&#62;/g, (_, name, id) => keep(custom(id, name)))
    .replace(/&#60;@&#38;\d+&#62;/g, '<b class="at">@role</b>')
    .replace(/&#60;@!?\d+&#62;/g, '<b class="at">@user</b>')
    .replace(/&#60;#\d+&#62;/g, '<b class="at">#channel</b>')
    .replace(/@(everyone|here)\b/g, '<b class="at">@$1</b>')
    .replace(/&#60;t:(\d{1,12})(?::(\w))?&#62;/g, (_, t, style) =>
      keep(`<span class="time">${esc(when(new Date(Number(t) * 1000), style))}</span>`),
    )
    .replace(
      /\[([^\]]+)\]\((?:&#60;)?(https?:[^)\s]+?)(?:&#62;)?\)/g,
      (_, t, u) => `${keep(`<a href="${u}">`)}${t}</a>`,
    )
    .replace(/(?:&#60;)?(https?:\/\/[^\s<>\uE000]+?)(?:&#62;)?(?=[\s<\uE000)]|$)/g, (_, u) =>
      keep(`<a href="${u}">${u}</a>`),
    )
    .replace(/\|\|(.+?)\|\|/gs, '<span class="spoiler">$1</span>')
    .replace(/\*\*(.+?)\*\*/gs, "<b>$1</b>")
    .replace(/__(.+?)__/gs, "<u>$1</u>")
    .replace(/~~(.+?)~~/gs, "<s>$1</s>")
    .replace(/(^|\W)[*_](\S.*?)[*_](?=\W|$)/g, "$1<i>$2</i>")
    .replace(/^&#62;&#62;&#62; ([\s\S]+)$/m, (_, t) => quote(t))
    .replace(
      /(?:^&#62; .*(?:\n|$))+/gm,
      (block) =>
        quote(block.replace(/^&#62; /gm, "").replace(/\n$/, "")) +
        (block.endsWith("\n") ? "\n" : ""),
    )
    .replace(/^(#{1,3}) (.+)$/gm, (_, h: string, t) => `<h${h.length}>${t}</h${h.length}>`)
    .replace(/^-# (.+)$/gm, "<small>$1</small>")
    .replace(
      /^( *)[-*] (.+)$/gm,
      (_, deep: string, t) =>
        `<div class="li" style="margin-left:${8 + deep.length * 8}px">• ${t}</div>`,
    )
    .replace(
      /^( *)(\d+)\. (.+)$/gm,
      (_, deep: string, n, t) =>
        `<div class="li" style="margin-left:${8 + deep.length * 8}px">${n}. ${t}</div>`,
    )
    .replace(/(<\/(?:h\d|blockquote|div)>)\n/g, "$1")
    .replaceAll("\n", "<br>")
    .replace(/\uE000(\d+)\uE000/g, (_, i) => code[Number(i)] ?? "");
}

const hex = (c: Embed["color"]) =>
  typeof c === "number"
    ? `#${c.toString(16).padStart(6, "0")}`
    : /^#?[0-9a-f]{6}$/i.test(c ?? "")
      ? `#${c?.replace("#", "")}`
      : "#4e5058";
/** The address behind `attachment://name`: the file the message uploads under that name. */
type Find = (url: unknown) => File | undefined;
const finder = (m: Shown): Find => {
  const byName = new Map(
    (m.message.attachments ?? []).map((a) => [a.filename, m.media?.[a.id]] as const),
  );
  return (url) => {
    const u = String(url ?? "");
    return u.startsWith("attachment://")
      ? byName.get(u.slice(13))
      : u
        ? { url: u, video: /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u), picture: true, name: u }
        : undefined;
  };
};
const hidden = (html: string, spoiler?: boolean) =>
  spoiler ? `<div class="blur">${html}<b>SPOILER</b></div>` : html;
const show = (f: File | undefined, cls = "big") =>
  !f
    ? ""
    : f.video
      ? `<video class="${cls}" src="${src(f.url)}" muted controls></video>`
      : f.picture
        ? picture(f.url, cls)
        : `<p class="file">📄 ${esc(f.name)}</p>`;
const emojiOf = (e?: { id?: string; name?: string }) =>
  e ? (e.id ? custom(e.id, e.name) : esc(e.name)) : "";
const button = (b: Component) =>
  `<a class="button${b.disabled ? " off" : ""}" href="${src(b.url)}">${emojiOf(b.emoji)} ${esc(b.label)} ↗</a>`;

/** Components in their order, as a card shows them. */
const drawn = (list: Component[], find: Find): string =>
  list
    .map((c): string => {
      const inside = () => drawn(c.components ?? [], find);
      switch (c.type) {
        case 1:
          return `<div class="row">${(c.components ?? []).map(button).join("")}</div>`;
        case 9:
          return `<div class="section"><div>${inside()}</div>${c.accessory?.type === 2 ? button(c.accessory) : hidden(show(find(c.accessory?.media?.url), "thumb"), c.accessory?.spoiler)}</div>`;
        case 10:
          return `<div class="text">${markdown(c.content ?? "")}</div>`;
        case 12:
          return `<div class="gallery n${Math.min(c.items?.length ?? 1, 3)}">${(c.items ?? []).map((i) => hidden(show(find(i.media?.url)), i.spoiler)).join("")}</div>`;
        case 13: {
          const f = find(c.file?.url);
          return hidden(`<p class="file">📄 ${esc(f?.name)}</p>`, c.spoiler);
        }
        case 14:
          return `<div class="gap${c.divider === false ? "" : " line"}" style="margin:${c.spacing === 2 ? 16 : 8}px 0"></div>`;
        case 17:
          return hidden(
            `<div class="embed card" style="border-color:${hex(c.accent_color)}">${inside()}</div>`,
            c.spoiler,
          );
        case 24:
          return (c.items ?? [])
            .map(
              (i) =>
                `<details${i.expanded ? " open" : ""}><summary><b>${esc(i.label)}</b>${i.description ? `<br><small>${esc(i.description)}</small>` : ""}</summary>${drawn(i.components ?? [], find)}</details>`,
            )
            .join("");
        default:
          return "";
      }
    })
    .join("");
const embed = (e: Embed, find: Find) =>
  `<div class="embed" style="border-color:${hex(e.color)}">${show(find(e.thumbnail?.url), "thumb")}${e.author?.name ? `<p class="by">${show(find(e.author.icon_url), "icon")}${esc(e.author.name)}</p>` : ""}${e.title ? `<p class="title">${markdown(e.title)}</p>` : ""}${e.description ? `<p>${markdown(e.description)}</p>` : ""}${e.fields?.length ? `<div class="fields">${e.fields.map((f) => `<div class="${f.inline ? "in" : "full"}"><b>${markdown(f.name)}</b><br>${markdown(f.value)}</div>`).join("")}</div>` : ""}${show(find(e.image?.url))}${e.footer?.text || e.timestamp ? `<p class="foot">${show(find(e.footer?.icon_url), "icon")}${[esc(e.footer?.text), e.timestamp ? esc(when(new Date(e.timestamp))) : ""].filter(Boolean).join(" • ")}</p>` : ""}</div>`;

/** A classic message: its words, the files no embed names, its embeds, poll and buttons. */
function classic(m: Shown): string {
  const { content, embeds = [], components = [], attachments, poll } = m.message;
  const named = JSON.stringify(embeds);
  const files = attachments
    ? attachments.filter((a) => !named.includes(`attachment://${a.filename}`))
    : (m.media ?? []).map((f, id) => ({ id, filename: f.name }));
  const find = finder(m);
  return [
    content ? `<div class="text">${markdown(content)}</div>` : "",
    ...files.map((a) => hidden(show(m.media?.[a.id]), a.filename.startsWith("SPOILER_"))),
    ...embeds.map((e) => embed(e, find)),
    poll
      ? `<div class="embed"><p class="title">${esc(poll.question.text)}</p>${poll.answers.map((a) => `<p class="answer">${emojiOf(a.poll_media.emoji)} ${esc(a.poll_media.text)}</p>`).join("")}</div>`
      : "",
    drawn(components, find),
  ].join("");
}
const CARD = 1 << 15;

/** The messages as one page. A close likeness of Discord's dark theme, not its exact pixels. */
export const page = (who: { name: string; picture?: string | null }, shown: Shown[], width = 620) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(who.name)}</title><style>
*{box-sizing:border-box}html{background:#313338}body{margin:0;padding:16px;max-width:${width}px;color:#dbdee1;font:16px/1.375 "gg sans","Noto Sans",Helvetica,Arial,sans-serif}
p{margin:4px 0}a{color:#00a8fc;text-decoration:none}.m{display:flex;gap:16px;margin:0 0 20px}.m>:last-child{min-width:0;flex:1;max-width:520px}
.face{width:40px;height:40px;border-radius:50%;background:#5865f2;flex:none;object-fit:cover}.name{color:#f2f3f5;font-weight:600}
.embed{background:#2b2d31;border-left:4px solid;border-radius:4px;padding:8px 16px 14px 12px;margin:6px 0;overflow:hidden;font-size:14px}
.title{color:#f2f3f5;font-weight:600;font-size:16px}.by{font-weight:600}.foot,small{color:#949ba4;font-size:12px}.big{display:block;max-width:100%;border-radius:4px;margin:10px 0 0}
.thumb{float:right;width:80px;height:80px;object-fit:cover;border-radius:4px;margin:4px 0 8px 16px}.fields{display:flex;flex-wrap:wrap;gap:8px}.in{flex:1 0 30%}.full{flex:1 0 100%}
.row{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.button{background:#4e5058;color:#fff;border-radius:4px;padding:7px 16px;font-size:14px;font-weight:500}.off{opacity:.5}
.emoji{width:22px;height:22px;vertical-align:bottom}.at{background:#3c4270;color:#c9cdfb;border-radius:3px;padding:0 2px;font-weight:500}h1,h2,h3{margin:6px 0;color:#f2f3f5;line-height:1.3}h1{font-size:24px}h2{font-size:20px}h3{font-size:16px}
blockquote{margin:0;padding-left:12px;border-left:4px solid #4e5058}code,pre{background:#1e1f22;border-radius:3px;padding:0 3px}pre{padding:8px;margin:4px 0;white-space:pre-wrap;font-size:14px}
.card{font-size:16px;padding:12px 16px;border-radius:8px}.text{margin:4px 0;overflow-wrap:anywhere}.section{display:flex;gap:12px;justify-content:space-between}.section>:first-child{min-width:0}.section>.button{align-self:center;flex:none}.section .thumb{float:none;margin:4px 0;flex:none}
.gallery{display:grid;gap:4px;margin:8px 0}.n2{grid-template-columns:1fr 1fr}.n3{grid-template-columns:1fr 1fr 1fr}.gallery .big{margin:0;width:100%;height:100%;object-fit:cover}.gap.line{border-top:1px solid #4e5058}
.file,.answer{background:#1e1f22;border-radius:6px;padding:10px 12px}.time{background:#3f4147;border-radius:3px;padding:0 2px}.spoiler{background:#1e1f22;border-radius:3px;color:#80848e}.icon{width:20px;height:20px;border-radius:50%;vertical-align:middle;margin-right:6px}
.blur{position:relative;overflow:hidden}.blur>:first-child{filter:blur(18px)}.blur>b{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:#000a;border-radius:16px;padding:4px 12px;font-size:14px}
details{background:#1e1f2266;border-radius:6px;padding:8px 12px;margin:4px 0}</style><body>${shown
    .map((m) => {
      const { username, avatar_url, flags = 0, components = [] } = m.message;
      const face = avatar_url ?? who.picture;
      const body = flags & CARD ? drawn(components, finder(m)) : classic(m);
      return `<div class="m">${face ? picture(face, "face") : '<div class="face"></div>'}<div><span class="name">${esc(username ?? who.name)}</span>${body}</div></div>`;
    })
    .join("")}</body></html>`;

const CHROMES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

/** Writes the page to `out`: .html as it is, .png as Chrome draws it `width` pixels wide. */
/** Writes the preview to `to` (HTML, or a PNG through Chrome); answers the absolute path written. */
export function draw(html: string, to: string, width: number): string {
  const out = resolve(to);
  if (!/\.png$/i.test(out)) {
    writeFileSync(out, html);
    return out;
  }
  const chrome = CHROMES.find((c) => c && existsSync(c));
  if (!chrome)
    throw new UsageError("A .png needs Chrome (set CHROME_PATH); --out preview.html needs nothing");
  const file = join(tmpdir(), `indrava-preview-${process.pid}.html`);
  const window = Math.max(width, 500); // Chrome goes no narrower: the page has its own width
  const measured = `${html}<script>addEventListener("load",()=>{document.body.dataset.h=document.documentElement.scrollHeight})</script>`;
  const run = (...args: string[]) =>
    execFileSync(
      chrome,
      [
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--allow-file-access-from-files",
        ...args,
        pathToFileURL(file).href,
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 60_000,
        maxBuffer: 2 ** 26,
      },
    );
  try {
    writeFileSync(file, measured);
    const h = /data-h="(\d+)"/.exec(run(`--window-size=${window},600`, "--dump-dom"))?.[1];
    run(`--window-size=${window},${Math.min(Number(h ?? 1600), 16_000)}`, `--screenshot=${out}`);
  } finally {
    rmSync(file, { force: true });
  }
  // Chrome can end without writing (a sandbox, a profile lock): say so instead of "Wrote"
  if (!existsSync(out))
    throw new UsageError(
      `Chrome wrote no ${out}; --out preview.html needs no Chrome (or set CHROME_PATH)`,
    );
  return out;
}
