// A whole partner broadcast as one file (YAML or JSON): its parts, edits and replies in plain
// objects. Pure: files are read through `read`, nothing here talks to the API.
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { dirname, extname, isAbsolute, resolve } from "node:path";
import { parse, stringify } from "yaml";
import { seconds, UsageError } from "#/args-error.ts";

type Obj = Record<string, unknown>;
export type Button = { label: string; url: string; emoji?: string; disabled?: boolean };
export type Part = {
  id: string;
  text: string;
  /** absolute paths of local files, or media ids */
  media: string[];
  delay?: number;
  embeds: Obj[];
  buttons: Button[];
  /** what else the part has of its own (layout, accentColor ...), as `partSettings` takes it */
  look: Obj;
};
export type Edit = { id: string; at?: string; part: number; change: Part };
export type Reply = { id: string; at?: string; part: number; message: Part; settings: Obj };
export type Manifest = {
  name: string;
  group: string;
  testGroup?: string;
  client?: string;
  parts: Part[];
  edits: Edit[];
  replies: Reply[];
  values: Obj;
  settings: Obj;
  /** the discount codes each server gets: the target's settings.codes */
  codes?: Obj;
  /** sends the same content to a channel again within 24 hours */
  allowDuplicate: boolean;
};

const LOOK =
  "layout blocks accentColor cardDivider cardSpoiler cardFrame suppressEmbeds silent tts senderName senderAvatarUrl files".split(
    " ",
  );
const POLL = ["pollOptions", "pollMultiple", "pollDurationMinutes"];
const WORDS = ["text", "embed", "embeds", "buttons", ...LOOK];
const KEYS = {
  manifest:
    "name group testGroup client allowDuplicate codes parts edits replies vars liveValues settings".split(
      " ",
    ),
  part: ["id", "media", "delay", "liveValues", "poll", ...WORDS],
  edit: ["id", "at", "part", "patch"],
  reply: ["id", "at", "part", "link", "mentions", "media", "partnerPings", ...WORDS],
};
/** Filled in by Indrava for each partner: a manifest's own `vars` may not take these names. */
const SERVER =
  /^(partner|server|value|group|campaign|workspace|reply|run|code|snippet|emoji|date|time)([.:]|$)/;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

function only(o: Obj, keys: string[], where: string): void {
  const odd = Object.keys(o).filter((k) => !keys.includes(k));
  if (odd.length)
    throw new UsageError(`${where}: unknown ${odd.join(", ")} (it takes ${keys.join(", ")})`);
}
const list = (v: unknown, where: string): unknown[] => {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new UsageError(`${where} must be a list`);
  return v;
};
const object = (v: unknown, where: string): Obj => {
  if (!isObj(v)) throw new UsageError(`${where} must be an object`);
  return v;
};

/**
 * `{name}` of the manifest's own vars filled in, at any depth; every other placeholder stays.
 * `{name|t:R}` of a date is Discord's timestamp, shown in each reader's own zone.
 */
export function fill<T>(value: T, vars: Obj): T {
  if (typeof value === "string")
    return value.replace(
      /\{([A-Za-z0-9_.-]+)(?:\|t:([tTdDfFsSR]))?\}/g,
      (whole, k: string, style?: string) => {
        if (!Object.hasOwn(vars, k)) return whole;
        if (!style) return String(vars[k]);
        const at = timeOf(vars[k]);
        if (!at) throw new UsageError(`${whole}: ${k} is no time with an offset, e.g. ${EXAMPLE}`);
        return `<t:${Math.floor(+at / 1000)}:${style}>`;
      },
    ) as T;
  if (Array.isArray(value)) return value.map((v) => fill(v, vars)) as T;
  if (isObj(value))
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, vars)])) as T;
  return value;
}

const EXAMPLE = "2026-12-24T18:00:00Z";
/** A time that says its offset; undefined for anything else. */
const timeOf = (v: unknown): Date | undefined => {
  const at = new Date(String(v));
  return Number.isNaN(+at) || !/(Z|[+-]\d\d:?\d\d)$/i.test(String(v)) ? undefined : at;
};

/** A path of the file: relative to it, absolute, or from the home folder. */
const pathOf = (dir: string, p: string) =>
  /^~[\\/]/.test(p) ? resolve(homedir(), p.slice(2)) : resolve(dir, p);

/** A local file: absolute (C:\\ or C:/ on Windows too), ./, ../, ~/, or a bare name with an extension. */
export const isPath = (v: string) =>
  isAbsolute(v) ||
  /^[A-Za-z]:[\\/]/.test(v) ||
  /^(\.{0,2}|~)[\\/]/.test(v) ||
  (!!extname(v) && !/^\w{2,}:/.test(v) && !v.startsWith("{"));
const PICTURE = ["image", "thumbnail"];
const ICON = ["author", "footer"];
/** `fn` over every picture address of an embed: image, thumbnail, author and footer icons. */
const eachPicture = (e: Obj, fn: (url: string) => string): Obj =>
  Object.fromEntries(
    Object.entries(e).map(([k, v]) => {
      const key = PICTURE.includes(k) ? "url" : ICON.includes(k) ? "icon_url" : "";
      const url = key && isObj(v) ? v[key] : undefined;
      return [k, typeof url === "string" ? { ...(v as Obj), [key]: fn(url) } : v];
    }),
  );

function embedOf(raw: unknown, dir: string, where: string): Obj {
  const e = { ...object(raw, where) };
  // `thumbnail: ./x.png` is short for `thumbnail: { url: ./x.png }`
  for (const k of PICTURE) if (typeof e[k] === "string") e[k] = { url: e[k] };
  return eachPicture(e, (url) => (isPath(url) ? pathOf(dir, url) : url));
}

/**
 * Blocks with each file they name (a path or a media id) as its place in the part's `media`,
 * added there when it is new. Addresses and placeholders stay; the API checks the rest.
 */
function placed(value: unknown, media: string[], dir: string): unknown {
  const file = (v: unknown): unknown => {
    if (typeof v !== "string" || /^(https?:|\{)/.test(v)) return v;
    const f = isPath(v) ? pathOf(dir, v) : v;
    if (!media.includes(f)) media.push(f);
    return media.indexOf(f);
  };
  const item = (v: unknown) =>
    isObj(v) && v.file !== undefined ? { ...v, file: file(v.file) } : file(v);
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!isObj(v)) return v;
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [
        k,
        k === "gallery" && Array.isArray(x)
          ? x.map(item)
          : k === "thumbnail" || k === "file"
            ? item(x)
            : walk(x),
      ]),
    );
  };
  return walk(value);
}

/** Reads and checks a manifest. `given` (--var) wins over the file's `vars`. */
export function load(
  file: string,
  read: (path: string) => string,
  given: Record<string, string> = {},
): Manifest {
  const path = resolve(file);
  const data = (p: string): unknown => {
    let text: string;
    try {
      text = read(p);
    } catch {
      throw new UsageError(`Cannot read ${p}`);
    }
    try {
      return parse(text);
    } catch (e) {
      throw new UsageError(`${p}: ${(e as Error).message}`);
    }
  };
  const raw = object(data(path), file);
  only(raw, KEYS.manifest, file);
  const vars = { ...(raw.vars === undefined ? {} : object(raw.vars, "vars")), ...given };
  const taken = Object.keys(vars).filter((k) => SERVER.test(k));
  if (taken.length)
    throw new UsageError(`vars: ${taken.join(", ")} is filled in by Indrava; pick another name`);
  const dir = dirname(path);
  const m = fill({ ...raw, vars: undefined }, vars) as Obj;
  if (!m.name || !m.group) throw new UsageError(`${file} needs a name and a group`);

  const values: Obj = { ...(m.liveValues as Obj) };
  // an embed as an object, or the path of a JSON or YAML file that holds one
  const embed = (v: unknown, where: string): Obj[] => {
    if (typeof v !== "string") return [embedOf(v, dir, where)];
    const p = pathOf(dir, v);
    const found = fill(data(p), vars);
    return (Array.isArray(found) ? found : [found]).map((e) => embedOf(e, dirname(p), v));
  };
  const buttons = (v: unknown, where: string): Button[] =>
    list(v, `${where}: buttons`).map((b, i) => {
      const o = object(b, `${where}: button ${i + 1}`);
      only(o, ["label", "url", "emoji", "disabled"], `${where}: button ${i + 1}`);
      if (!(o.label || o.emoji) || !o.url)
        throw new UsageError(`${where}: button ${i + 1} needs a url, and a label or an emoji`);
      return {
        // the emoji stands before the label, as the API stores it
        label: [o.emoji, o.label].filter(Boolean).join(" "),
        url: String(o.url),
        ...(o.disabled === true && { disabled: true }),
      };
    });
  const words = (o: Obj, id: string, where: string, base?: Part): Part => {
    if (o.embed !== undefined && o.embeds !== undefined)
      throw new UsageError(`${where}: give embed or embeds, not both`);
    if (o.blocks !== undefined && (o.embed !== undefined || o.embeds !== undefined))
      throw new UsageError(`${where}: blocks stand instead of embeds; give one of them`);
    const ask = o.poll === undefined ? undefined : object(o.poll, `${where}: poll`);
    if (ask) only(ask, ["question", "answers", "duration", "multiple"], `${where}: poll`);
    const poll = ask && {
      pollOptions: list(ask.answers, `${where}: poll answers`)
        .map((a) => (isObj(a) ? [a.emoji, a.text].filter(Boolean).join(" ") : String(a)))
        .join("\n"),
      ...(ask.multiple === true && { pollMultiple: true }),
      ...(ask.duration !== undefined && {
        pollDurationMinutes: Math.round(seconds(String(ask.duration)) / 60),
      }),
    };
    const media = (o.media === undefined ? (base?.media ?? []) : [o.media].flat().map(String)).map(
      (p) => (isPath(p) ? pathOf(dir, p) : p),
    );
    for (const b of Array.isArray(o.blocks) ? o.blocks : [])
      if (isObj(b) && "type" in b)
        throw new UsageError(
          `${where}: a block is keyed by its kind, e.g. { text: "Hi" } or { gallery: [./a.png] }, not { type: "${String(b.type)}" } (indrava broadcast schema)`,
        );
    const blocks = o.blocks === undefined ? undefined : placed(o.blocks, media, dir);
    const look = Object.fromEntries(
      LOOK.flatMap((k) => (o[k] === undefined ? [] : [[k === "files" ? "media" : k, o[k]]])),
    );
    return {
      id,
      text: ask
        ? String(ask.question ?? "")
        : o.text === undefined
          ? (base?.text ?? "")
          : String(o.text),
      media,
      // a card's blocks stand instead of embeds
      embeds:
        blocks !== undefined
          ? []
          : o.embeds !== undefined
            ? list(o.embeds, `${where}: embeds`).flatMap((e) => embed(e, where))
            : o.embed !== undefined
              ? embed(o.embed, where)
              : (base?.embeds ?? []),
      buttons: o.buttons === undefined ? (base?.buttons ?? []) : buttons(o.buttons, where),
      look: { ...base?.look, ...look, ...(blocks !== undefined && { blocks }), ...poll },
      ...(o.delay !== undefined && { delay: seconds(String(o.delay)) }),
    };
  };

  const top = m.settings === undefined ? {} : object(m.settings, "settings");
  // a card's words in settings are each part's own (their files are the part's), unless the part sets them
  const shared = Object.fromEntries(
    Object.entries(top).filter(([k]) => WORDS.includes(k) && k !== "text"),
  );
  const settings = Object.fromEntries(
    Object.entries(top).filter(([k]) => !(k in shared) && k !== "allowDuplicate"),
  );
  const parts = list(m.parts, "parts").map((p, i) => {
    const own = object(p, `part ${i + 1}`);
    // a part's own blocks or embeds stand instead of all of the shared ones
    const body = ["blocks", "embed", "embeds"];
    const o = {
      ...Object.fromEntries(
        Object.entries(shared).filter(([k]) => !body.includes(k) || !body.some((x) => x in own)),
      ),
      ...own,
    };
    const id = String(o.id ?? i + 1);
    only(o, KEYS.part, `part ${id}`);
    if (o.poll !== undefined && o.text !== undefined)
      throw new UsageError(`part ${id}: the poll's question is its text; leave text out`);
    for (const [k, v] of Object.entries((o.liveValues as Obj) ?? {})) {
      // a live value belongs to the whole post: two parts cannot start it differently
      if (Object.hasOwn(values, k) && values[k] !== v)
        throw new UsageError(`liveValues: ${k} has two starting values`);
      values[k] = v;
    }
    return words(o, id, `part ${id}`);
  });
  if (!parts.length) throw new UsageError(`${file} has no parts`);
  const twice = parts.find((p, i) => parts.findIndex((x) => x.id === p.id) !== i);
  if (twice) throw new UsageError(`Two parts are named ${twice.id}`);
  const indexOf = (v: unknown, where: string) => {
    if (v === undefined && parts.length === 1) return 0;
    const i = parts.findIndex((p) => p.id === String(v));
    if (i < 0)
      throw new UsageError(
        `${where}: no part "${String(v ?? "")}" (parts: ${parts.map((p) => p.id).join(", ")})`,
      );
    return i;
  };
  const time = (v: unknown, where: string) => {
    if (v === undefined) return {};
    const at = timeOf(v);
    if (!at)
      throw new UsageError(
        `${where}: at "${String(v)}" is no time with an offset, e.g. ${EXAMPLE}`,
      );
    return { at: at.toISOString() };
  };
  const edits = list(m.edits, "edits").map((e, i): Edit => {
    const o = object(e, `edit ${i + 1}`);
    const id = String(o.id ?? i + 1);
    const where = `edit ${id}`;
    only(o, KEYS.edit, where);
    const part = indexOf(o.part, where);
    const base = parts[part] as Part;
    const patch = { ...object(o.patch, `${where}: patch`) };
    only(patch, ["media", ...WORDS], `${where}: patch`);
    // an embed in a patch is merged into the part's first one
    if (isObj(patch.embed) && base.embeds.length) {
      patch.embeds = [{ ...base.embeds[0], ...patch.embed }, ...base.embeds.slice(1)];
      delete patch.embed;
    }
    return { id, part, change: words(patch, base.id, where, base), ...time(o.at, where) };
  });
  const replies = list(m.replies, "replies").map((r, i): Reply => {
    const o = object(r, `reply ${i + 1}`);
    const id = String(o.id ?? i + 1);
    const where = `reply ${id}`;
    only(o, KEYS.reply, where);
    const link = o.link === undefined ? {} : object(o.link, `${where}: link`);
    only(link, ["button", "text"], `${where}: link`);
    return {
      id,
      part: indexOf(o.part, where),
      message: words(o, id, where),
      settings: {
        ...(link.button !== undefined && {
          replyLink: "button",
          replyLinkLabel: String(link.button),
        }),
        ...(link.text !== undefined && { replyLink: "text" }),
        ...(o.mentions !== undefined && { mentions: o.mentions }),
        ...(o.partnerPings !== undefined && { partnerPings: o.partnerPings }),
      },
      ...time(o.at, where),
    };
  });
  return {
    name: String(m.name),
    group: String(m.group),
    ...(m.testGroup !== undefined && { testGroup: String(m.testGroup) }),
    ...(m.client !== undefined && { client: String(m.client) }),
    parts,
    edits,
    replies,
    values,
    settings,
    ...(m.codes !== undefined && { codes: object(m.codes, "codes") }),
    allowDuplicate: m.allowDuplicate === true || top.allowDuplicate === true,
  };
}

/** Every message of the broadcast: its parts, the parts after each edit, and the replies. */
export const messages = (m: Manifest): { where: string; part: Part }[] => [
  ...m.parts.map((part) => ({ where: `part ${part.id}`, part })),
  ...m.edits.map((e) => ({ where: `edit ${e.id}`, part: e.change })),
  ...m.replies.map((r) => ({ where: `reply ${r.id}`, part: r.message })),
];

/** Local files the broadcast needs: `media` of a message, `picture` of an embed. */
export const filesOf = (m: Manifest): { media: string[]; pictures: string[] } => {
  const all = messages(m).map((x) => x.part);
  const pictures = all.flatMap((p) =>
    p.embeds.flatMap((e) => {
      const found: string[] = [];
      eachPicture(e, (url) => {
        if (isAbsolute(url)) found.push(url);
        return url;
      });
      return found;
    }),
  );
  return {
    media: [...new Set(all.flatMap((p) => p.media.filter((f) => isAbsolute(f))))],
    pictures: [...new Set(pictures)],
  };
};

/** `{value.x}` that nothing starts and that has no fallback: it would be sent empty. One right after a `|` is itself a fallback ({code|{value.coupon_code}}), so it is left alone. */
export const emptyValues = (m: Manifest): string[] =>
  messages(m).flatMap(({ where, part }) =>
    [
      ...JSON.stringify([part.text, part.embeds, part.buttons, part.look.blocks]).matchAll(
        /(?<!\|)\{value\.([\w-]+)\}/g,
      ),
    ]
      .filter(([, k]) => !Object.hasOwn(m.values, k as string))
      .map(([whole]) => `${where}: ${whole} has no starting value (liveValues) and no fallback`),
  );

/** Uploaded files: path to media id, and path to the lasting address of an embed's picture. */
export type Files = { media: Record<string, string>; pictures: Record<string, string> };

const withPictures = (embeds: Obj[], files: Files): Obj[] =>
  embeds.map((e) => eachPicture(e, (url) => files.pictures[url] ?? url));
/** One part as `parts[i]` and `partSettings[i]` take it. */
export const wire = (p: Part, files: Files) => ({
  part: {
    text: p.text,
    mediaIds: p.media.map((f) => files.media[f] ?? f),
    ...(p.delay !== undefined && { delaySeconds: p.delay }),
  },
  own: {
    ...p.look,
    ...(p.embeds.length && { embeds: withPictures(p.embeds, files) }),
    ...(p.buttons.length && { buttons: p.buttons }),
  },
});

/** The POST /posts body of these parts (no action, time or key yet). */
export function bodyOf(
  m: Manifest,
  parts: Part[],
  to: { channelId: string; clientId?: string; test: boolean },
  files: Files,
  settings: Obj = {},
): Obj {
  const sent = parts.map((p) => wire(p, files));
  return {
    parts: sent.map((x) => x.part),
    targets: [
      {
        channelId: to.channelId,
        settings: {
          ...m.settings,
          ...(m.codes && { codes: { fileName: m.name, ...m.codes } }),
          ...settings,
          ...(Object.keys(m.values).length && { values: m.values }),
          partSettings: sent.map((x) => x.own),
          ...(to.test && { audience: "test" }),
        },
      },
    ],
    includeBroadcast: true,
    ...(to.clientId && { clientId: to.clientId }),
    ...(to.test && { testMode: true }),
  };
}

/** JSON with its keys in order: the same content is the same text. */
export const stable = (v: unknown): string =>
  JSON.stringify(v, (_, x) =>
    isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );
/** The same file gives the same key, so a second run returns the first post instead of sending. */
export const keyOf = (m: Manifest, what: string, body: Obj, again = "") =>
  `broadcast:${what}:${m.name.slice(0, 60)}:${createHash("sha256").update(stable(body)).update(again).digest("hex").slice(0, 32)}`;

// ---- a sent post, compared with the file or turned into one ----

export type Sent = {
  id: string;
  clientId?: string | null;
  testMode?: boolean;
  createdAt?: string;
  parts: { text: string; mediaIds?: string[]; delaySeconds?: number }[];
  targets: { channelId: string; parts?: Sent["parts"] | null; settings?: Obj }[];
};

const embedsFrom = (v: unknown): Obj[] => {
  const found = typeof v === "string" ? (v.trim() ? JSON.parse(v) : []) : (v ?? []);
  return (Array.isArray(found) ? found : [found]) as Obj[];
};
const buttonsFrom = (v: unknown): Button[] =>
  Array.isArray(v)
    ? (v as Button[])
    : String(v ?? "")
        .split("\n")
        .filter((l) => l.trim())
        .map((line) => {
          // the address stands after the last bar: a label may hold one ({emoji:x|fallback})
          const [, label = "", url = "", off] =
            /^(.*)\|\s*(\S*?)\s*(\|\s*disabled\s*)?$/i.exec(line) ?? [];
          return { label: label.trim(), url, ...(off && { disabled: true }) };
        });

/** Each part of a sent post as the manifest writes one. */
export function partsOf(post: Sent): Part[] {
  const t = post.targets[0];
  const { partSettings, values: _v, ...shared } = t?.settings ?? {};
  return (t?.parts ?? post.parts).map((p, i) => {
    const own = (Array.isArray(partSettings) ? partSettings[i] : (partSettings as Obj)?.[i]) as Obj;
    const s: Obj = { ...shared, ...own };
    const look = Object.fromEntries(
      [...LOOK, ...POLL, "media"].flatMap((k) =>
        s[k] === undefined || s[k] === "" ? [] : [[k, s[k]]],
      ),
    );
    if (typeof look.blocks === "string") look.blocks = JSON.parse(look.blocks);
    return {
      id: String(i + 1),
      text: p.text,
      media: p.mediaIds ?? [],
      ...(p.delaySeconds && { delay: p.delaySeconds }),
      embeds: embedsFrom(s.embeds),
      buttons: buttonsFrom(s.buttons),
      look,
    };
  });
}

export type Change = {
  part: number;
  id: string;
  fields: Record<string, { from: unknown; to: unknown }>;
};
/** What the file says differently from the sent post, per part. */
export function changes(m: Manifest, post: Sent, files: Files): Change[] {
  const sent = partsOf(post);
  if (sent.length !== m.parts.length)
    throw new UsageError(
      `The post has ${sent.length} parts and the file ${m.parts.length}: a sent post cannot gain or lose parts`,
    );
  return m.parts.flatMap((p, i) => {
    const was = sent[i] as Part;
    const now = {
      text: p.text,
      embeds: withPictures(p.embeds, files),
      buttons: p.buttons,
      media: p.media.map((f) => files.media[f] ?? f),
      ...p.look,
    };
    const before: Obj = {
      text: was.text,
      embeds: was.embeds,
      buttons: was.buttons,
      media: was.media,
      ...was.look,
    };
    const fields = Object.fromEntries(
      Object.entries(now).flatMap(([k, to]) =>
        stable(before[k] ?? null) === stable(to ?? null) ? [] : [[k, { from: before[k], to }]],
      ),
    );
    return Object.keys(fields).length ? [{ part: i, id: p.id, fields }] : [];
  });
}

/** Whether a part goes out as a card: Discord never turns a sent card back into a classic message. */
export const isCard = (p: Part) => p.look.layout === "card" || p.look.blocks !== undefined;
/** Parts a card was sent for that the file now writes as a classic message. */
export const uncarded = (m: Manifest, post: Sent): string[] => {
  const sent = partsOf(post);
  return m.parts.filter((p, i) => sent[i] && isCard(sent[i]) && !isCard(p)).map((p) => p.id);
};

/** The edit-all body of one changed part. */
export function editOf(c: Change): Obj {
  const { text, embeds, buttons, media, ...look } = c.fields;
  return {
    partIndex: c.part,
    ...((text || media) && {
      parts: [{ ...(text && { text: text.to }), ...(media && { mediaIds: media.to }) }],
    }),
    ...(embeds && { embeds: embeds.to }),
    ...(buttons && { buttons: buttons.to }),
    ...(Object.keys(look).length && {
      partSettings: Object.fromEntries(Object.entries(look).map(([k, v]) => [k, v.to])),
    }),
  };
}

/** A sent post as a manifest: the same message, with its uploaded files by media id. */
export function toYaml(post: Sent, group: string, client?: string): string {
  const s = post.targets[0]?.settings ?? {};
  const {
    partSettings: _p,
    values,
    embeds: _e,
    buttons: _b,
    audience: _a,
    confirm: _c,
    codes,
    codesAgain: _again,
    ...rest
  } = s as Obj;
  const settings = Object.fromEntries(
    Object.entries(rest).filter(
      ([k, v]) => ![...LOOK, ...POLL].includes(k) && k !== "media" && v !== "" && v != null,
    ),
  );
  const parts = partsOf(post).map(({ id, text, media, delay, embeds, buttons, look }) => {
    const { media: files, pollOptions, pollMultiple, pollDurationMinutes, ...own } = look;
    return {
      id,
      ...(delay && { delay: `${delay}s` }),
      ...(pollOptions
        ? {
            poll: {
              question: text,
              answers: String(pollOptions).split("\n"),
              ...(pollMultiple === true && { multiple: true }),
              ...(pollDurationMinutes !== undefined && { duration: `${pollDurationMinutes}m` }),
            },
          }
        : text && { text }),
      ...(media.length && { media: media.length === 1 ? media[0] : media }),
      ...own,
      ...(files !== undefined && { files }),
      ...(embeds.length === 1 ? { embed: embeds[0] } : embeds.length && { embeds }),
      ...(buttons.length && { buttons }),
    };
  });
  return stringify(
    {
      name: `post-${post.id.slice(0, 8)}`,
      group,
      ...(client && { client }),
      ...(isObj(codes) && { codes }),
      ...(isObj(values) && Object.keys(values).length && { liveValues: values }),
      ...(Object.keys(settings).length && { settings }),
      parts,
    },
    { lineWidth: 0 },
  );
}
