import { expect, test } from "vitest";
import { parse } from "#/args.ts";
import { UsageError } from "#/args-error.ts";
import { groupFor } from "#/broadcast.ts";
import { codeLines, fillCode } from "#/broadcast-codes.ts";
import { codesArgs } from "#/codes-args.ts";
import { markdown, page } from "#/discord-html.ts";
import {
  bodyOf,
  changes,
  editOf,
  emptyValues,
  filesOf,
  isPath,
  keyOf,
  load,
  type Sent,
  toYaml,
  uncarded,
} from "#/manifest.ts";

const YAML = `
name: pro-license
group: crossly-partners
client: Crossly
parts:
  - id: promo
    media: ./media/tour.mp4
    layout: card
    embed: ./embeds/promo.json
    buttons:
      - { label: Start free, url: "https://crossly.net/register" }
      - { label: "Use code {coupon_code}", url: "https://crossly.net/b?promo={coupon_code}" }
  - id: giveaway
    delay: 3s
    text: "{partner.roles} Free licenses"
    embed: { title: Giveaway, description: "{value.entries_label}", thumbnail: ./logo.png }
    buttons: [{ label: Join, url: "https://crossly.net/g/{giveaway.slug}?p={partner.key}" }]
    liveValues: { entries_label: "Be the first" }
edits:
  - at: "{giveaway.endsAt}"
    part: giveaway
    patch: { embed: { description: Ended }, buttons: [] }
replies:
  - part: giveaway
    embed: { title: Winners }
    link: { button: View the giveaway }
vars:
  giveaway.slug: test-9
  giveaway.endsAt: "2026-12-24T18:00:00Z"
`;
const read = (p: string) => {
  if (p === "/w/x.yaml") return YAML;
  if (p === "/w/embeds/promo.json") return '{"title":"Try {giveaway.slug}","image":"../pic.png"}';
  throw new Error("ENOENT");
};
const m = load("/w/x.yaml", read);
const files = {
  media: { "/w/media/tour.mp4": "m1" },
  pictures: { "/w/pic.png": "https://api.test/media/p/1/a", "/w/logo.png": "https://api.test/l" },
};

test("a manifest becomes the post body: plain objects, its own vars filled, partners' left", () => {
  expect(filesOf(m)).toEqual({
    media: ["/w/media/tour.mp4"],
    pictures: ["/w/pic.png", "/w/logo.png"],
  });
  const body = bodyOf(m, m.parts, { channelId: "c1", clientId: "k", test: true }, files);
  expect(body).toEqual({
    parts: [
      { text: "", mediaIds: ["m1"] },
      { text: "{partner.roles} Free licenses", mediaIds: [], delaySeconds: 3 },
    ],
    targets: [
      {
        channelId: "c1",
        settings: {
          values: { entries_label: "Be the first" },
          audience: "test",
          partSettings: [
            {
              layout: "card",
              embeds: [{ title: "Try test-9", image: { url: "https://api.test/media/p/1/a" } }],
              buttons: [
                { label: "Start free", url: "https://crossly.net/register" },
                {
                  label: "Use code {coupon_code}",
                  url: "https://crossly.net/b?promo={coupon_code}",
                },
              ],
            },
            {
              embeds: [
                {
                  title: "Giveaway",
                  description: "{value.entries_label}",
                  thumbnail: { url: "https://api.test/l" },
                },
              ],
              buttons: [{ label: "Join", url: "https://crossly.net/g/test-9?p={partner.key}" }],
            },
          ],
        },
      },
    ],
    includeBroadcast: true,
    clientId: "k",
    testMode: true,
  });
  // the same file is the same key; a test and a live send never share one
  expect(keyOf(m, "live", body)).toBe(keyOf(load("/w/x.yaml", read), "live", body));
  expect(keyOf(m, "live", body)).not.toBe(keyOf(m, "test", body));
  expect(keyOf(m, "live", body).length).toBeLessThanOrEqual(200);
});

test("an edit keeps what its patch leaves out; a reply links to its part", () => {
  expect(m.edits[0]).toMatchObject({
    at: "2026-12-24T18:00:00.000Z",
    part: 1,
    change: {
      text: "{partner.roles} Free licenses",
      buttons: [],
      embeds: [{ title: "Giveaway", description: "Ended" }],
    },
  });
  expect(m.replies[0]).toMatchObject({
    part: 1,
    settings: { replyLink: "button", replyLinkLabel: "View the giveaway" },
  });
});

test("mistakes in the file are named", () => {
  const bad = (yaml: string) => () => load("/w/y.yaml", () => yaml);
  const head = "name: a\ngroup: g\n";
  expect(bad(`${head}parts: [{ txet: hi }]`)).toThrow("part 1: unknown txet");
  expect(bad(`${head}parts: [{ text: hi }]\nedits: [{ part: no, patch: {} }]`)).toThrow(
    'no part "no"',
  );
  expect(bad(`${head}parts: [{ text: hi }]\nvars: { partner.key: x }`)).toThrow("filled in by");
  expect(bad(`${head}parts: [{ text: hi }]\nreplies: [{ text: x, at: tomorrow }]`)).toThrow(
    "no time with an offset",
  );
  const gone = `${head}parts: [{ embed: ./gone.json }]`;
  expect(() =>
    load("/w/y.yaml", (p) => {
      if (p === "/w/y.yaml") return gone;
      throw new Error("ENOENT");
    }),
  ).toThrow("Cannot read /w/gone.json");
  expect(
    emptyValues(load("/w/y.yaml", () => `${head}parts: [{ text: "{value.a} {value.b|0}" }]`)),
  ).toEqual(["part 1: {value.a} has no starting value (liveValues) and no fallback"]);
  expect(
    emptyValues(
      load(
        "/w/y.yaml",
        () => `${head}parts: [{ text: "{code|{value.coupon_code|NONE}} {code.deal|{value.d}}" }]`,
      ),
    ),
  ).toEqual([]);
});

test("a test send takes a test group only", () => {
  const g = (name: string, test: boolean) => ({ id: name, name, channelId: `c-${name}`, test });
  const live = g("Crossly-Partners", false);
  expect(groupFor(m, [live, g("tests", true)], false).channelId).toBe("c-Crossly-Partners");
  expect(groupFor(m, [live, g("tests", true)], true).name).toBe("tests");
  expect(() => groupFor(m, [live], true)).toThrow("No test group");
  expect(() => groupFor({ ...m, testGroup: "crossly-partners" }, [live], true)).toThrow(
    "not marked as a test group",
  );
});

test("a sent post exports to a file that has no changes against it", () => {
  const sent = {
    id: "post_12345678",
    ...bodyOf(m, m.parts, { channelId: "c1", test: false }, files),
  } as unknown as Sent;
  const yaml = toYaml(sent, "crossly-partners");
  const back = load("/w/z.yaml", () => yaml);
  expect(changes(back, sent, { media: {}, pictures: {} })).toEqual([]);
  const other = load("/w/z.yaml", () => yaml.replace("Giveaway", "Giveaway 2"));
  const [change, ...rest] = changes(other, sent, { media: {}, pictures: {} });
  expect(rest).toEqual([]);
  expect(change && editOf(change)).toMatchObject({
    partIndex: 1,
    embeds: [{ title: "Giveaway 2" }],
  });
  // a post made in the app: embeds and buttons as text
  const typed = {
    ...sent,
    parts: [{ text: "hi" }],
    targets: [
      { channelId: "c1", settings: { embeds: '[{"title":"T"}]', buttons: "A | https://a.b" } },
    ],
  };
  expect(toYaml(typed, "g")).toContain("label: A");
});

test("the drawn message escapes what partners wrote", () => {
  expect(markdown("**a** <script> <:ebay:12345> [x](javascript:alert)")).toBe(
    '<b>a</b> &#60;script&#62; <img class="emoji" alt=":ebay:" src="https://cdn.discordapp.com/emojis/12345.webp?size=48"> [x](javascript:alert)',
  );
  const html = page({ name: "P" }, [
    {
      message: {
        embeds: [{ title: "T", image: { url: "javascript:x" } }],
        components: [{ type: 1, components: [{ type: 2, label: "Go", url: "https://a.b" }] }],
      },
    },
    {
      message: {
        flags: 1 << 15,
        components: [
          {
            type: 17,
            components: [
              { type: 10, content: "# Big\n> a\n> b\n- one\n||boo|| `**raw**`" },
              { type: 12, items: [{ media: { url: "attachment://0-a.png" } }] },
              { type: 24, items: [{ label: "Rules", components: [{ type: 10, content: "in" }] }] },
            ],
          },
        ],
        attachments: [{ id: 0, filename: "0-a.png" }],
      },
      media: [{ url: "https://a.b/a.png", video: false, picture: true, name: "a.png" }],
    },
  ]);
  expect(html).not.toContain("javascript:");
  expect(html).toContain("Go");
  expect(html).toContain('src="https://a.b/a.png"');
  expect(html).toContain("<h1>Big</h1><blockquote>a<br>b</blockquote>");
  expect(html).toContain("• one");
  expect(html).toContain('<span class="spoiler">boo</span> <code>**raw**</code>');
  expect(html).toContain("Rules");
});

test("a card as blocks: files by path, a poll, timestamps, and no way back to classic", () => {
  const yaml = `
name: cards
group: g
vars: { ends: "2026-12-24T18:00:00Z" }
parts:
  - id: card
    media: ./tour.mp4
    blocks:
      - gallery: [0, { file: ./a.png, alt: Two }]
      - { text: "Ends {ends|t:R}", accessory: { thumbnail: "{partner.logoUrl}" } }
      - { buttons: [{ emoji: "{emoji:go|🚀}", label: Go, url: "https://a.b" }] }
  - id: vote
    poll: { question: Which?, answers: [{ emoji: 🍕, text: Pizza }, Pasta], duration: 2h }
edits:
  - { id: swap, part: card, patch: { media: ./new.mp4, blocks: [{ gallery: [./new.mp4] }] } }
`;
  const c = load("/w/c.yaml", () => yaml);
  expect(c.parts[0]).toMatchObject({
    media: ["/w/tour.mp4", "/w/a.png"],
    embeds: [],
    look: {
      blocks: [
        { gallery: [0, { file: 1, alt: "Two" }] },
        { text: "Ends <t:1798135200:R>", accessory: { thumbnail: "{partner.logoUrl}" } },
        { buttons: [{ emoji: "{emoji:go|🚀}", label: "Go", url: "https://a.b" }] },
      ],
    },
  });
  expect(c.parts[1]).toMatchObject({
    text: "Which?",
    look: { pollOptions: "🍕 Pizza\nPasta", pollDurationMinutes: 120 },
  });
  expect(c.edits[0]?.change).toMatchObject({
    media: ["/w/new.mp4"],
    look: { blocks: [{ gallery: [0] }] },
  });
  const up = { media: { "/w/tour.mp4": "m1", "/w/a.png": "m2" }, pictures: {} };
  const sent = {
    id: "post_1",
    ...bodyOf(c, c.parts, { channelId: "c1", test: false }, up),
  } as unknown as Sent;
  const back = load("/w/z.yaml", () => toYaml(sent, "g"));
  expect(changes(back, sent, { media: {}, pictures: {} })).toEqual([]);
  // new files travel in the edit as media ids
  const [swapped] = changes(
    load("/w/z.yaml", () => toYaml(sent, "g").replace("- m2", "- m3")),
    sent,
    { media: {}, pictures: {} },
  );
  expect(swapped && editOf(swapped)).toMatchObject({ parts: [{ mediaIds: ["m1", "m3"] }] });
  const plain = load("/w/z.yaml", () => "name: a\ngroup: g\nparts: [{ text: a }, { text: b }]");
  expect(uncarded(plain, sent)).toEqual(["1"]);
});

test("broadcast and unsend options", () => {
  expect(parse(["broadcast", "send", "-f", "x.yaml", "--test", "--var", "a=b=c"])).toMatchObject({
    name: "broadcast",
    verb: "send",
    file: "x.yaml",
    test: true,
    vars: { a: "b=c" },
  });
  expect(parse(["broadcast", "export", "p1"])).toMatchObject({ verb: "export", post: "p1" });
  expect(() => parse(["broadcast", "diff", "-f", "x.yaml"])).toThrow(UsageError);
  expect(() => parse(["broadcast", "send"])).toThrow(UsageError);
  expect(
    parse(["posts", "unsend", "p1", "--partner", "a,b", "--part", "2", "--yes"]),
  ).toMatchObject({ name: "posts unsend", id: "p1", partners: ["a", "b"], part: 2, yes: true });
  expect(() => parse(["posts", "unsend", "p1", "--part", "0"])).toThrow(UsageError);
});

test("blocks under settings are each part's, with their paths uploaded; allowDuplicate reaches the post", () => {
  const yaml = `name: a
group: g
allowDuplicate: true
settings:
  blocks: [{ gallery: [./grid.png] }, { text: hi, accessory: { thumbnail: ./logo.png } }]
  confirm: true
parts:
  - { id: one }
  - { id: two, embed: { title: Own } }
`;
  const m = load("/w/a.yaml", () => yaml);
  expect(filesOf(m).media).toEqual(["/w/grid.png", "/w/logo.png"]);
  const body = bodyOf(
    m,
    m.parts,
    { channelId: "c", test: false },
    {
      media: { "/w/grid.png": "med_1", "/w/logo.png": "med_2" },
      pictures: {},
    },
  );
  // a check refuses it: only the send adds it
  expect(m.allowDuplicate).toBe(true);
  expect(body.allowDuplicate).toBeUndefined();
  const [target] = body.targets as { settings: Record<string, unknown> }[];
  expect(target?.settings.confirm).toBe(true);
  expect(target?.settings.blocks).toBeUndefined();
  const [one, two] = (target?.settings.partSettings ?? []) as Record<string, unknown>[];
  expect(one?.blocks).toEqual([{ gallery: [0] }, { text: "hi", accessory: { thumbnail: 1 } }]);
  expect(two?.blocks).toBeUndefined();
  expect((body.parts as { mediaIds: string[] }[]).map((p) => p.mediaIds)).toEqual([
    ["med_1", "med_2"],
    [],
  ]);
  expect(() =>
    load("/w/b.yaml", () => `name: a\ngroup: g\nparts: [{ blocks: [{ type: text, text: hi }] }]`),
  ).toThrow("keyed by its kind");
});

test("local files are told apart from ids and addresses on Windows too", () => {
  for (const p of [
    "./a.png",
    "a.png",
    "../m/a.mp4",
    "~/m/a.png",
    "C:\\Users\\x\\a.png",
    "C:/Users/x/a.png",
    ".\\a.png",
    "/tmp/a.png",
  ])
    expect(isPath(p), p).toBe(true);
  for (const v of [
    "med_01abc",
    "https://a.example/x.png",
    "{partner.logoUrl}",
    "attachment://a.png",
  ])
    expect(isPath(v), v).toBe(false);
});

test("a file's codes key goes into the target settings, and not into a reply", () => {
  const text = `name: n\ngroup: g\ncodes:\n  codePattern: "{server.code}{season}{yy}"\n  window: { startsAt: send, endsAt: "send + 30d" }\nparts:\n  - { id: a, text: "Code {code}" }\n`;
  const m = load("x.yaml", () => text, {});
  expect(m.codes).toMatchObject({ codePattern: "{server.code}{season}{yy}" });
  const to = { channelId: "c1", test: false };
  const send = bodyOf(m, m.parts, to, { media: {}, pictures: {} }, { codesAgain: true });
  expect((send.targets as { settings: object }[])[0]?.settings).toMatchObject({
    codes: { codePattern: "{server.code}{season}{yy}" },
    codesAgain: true,
  });
  const reply = bodyOf(m, m.parts, to, { media: {}, pictures: {} }, { codes: undefined });
  expect(JSON.stringify(reply)).not.toContain("codePattern");
  expect(() => load("x.yaml", () => "name: n\ngroup: g\ncodes: 5\nparts: []\n", {})).toThrow(
    UsageError,
  );
});

test("plan lines and preview fill in the suggested code", () => {
  const s = {
    serverKey: "wolves",
    code: "WOLVESWINTER26",
    window: { startsAt: "2026-12-20T10:00:00Z", endsAt: "2026-12-30T10:00:00Z" },
    discount: { type: "percent", value: 20 },
    problems: [{ message: "too long" }],
  };
  const { lines, problems } = codeLines([s]);
  expect(lines[0]).toContain("WOLVESWINTER26");
  expect(lines[0]).toContain("20%");
  expect(problems).toEqual([{ message: "codes, wolves: too long", severity: "error" }]);
  const text = fillCode("{code} {code.discount} {code.endsAt:R} {code|X} {code.url}", s);
  expect(text).toBe(
    `WOLVESWINTER26 20% <t:${Math.floor(Date.parse(s.window.endsAt) / 1000)}:R> WOLVESWINTER26 {code.url}`,
  );
});

test("servers set-code and codes pattern take their words", () => {
  expect(codesArgs(["servers", "set-code", "wolves", "wolves"])).toMatchObject({
    verb: "server-code",
    code: "WOLVES",
  });
  expect(codesArgs(["groups", "set-code", "Crossly VIP", "none"])).toMatchObject({ code: null });
  expect(() => codesArgs(["servers", "set-code", "wolves"])).toThrow(UsageError);
  expect(codesArgs(["servers", "set-code", "--from", "{server.name}", "--yes"])).toMatchObject({
    verb: "server-codes",
    from: "{server.name}",
    dryRun: false,
  });
  expect(codesArgs(["servers", "set-code", "--csv", "c.csv"])).toMatchObject({ dryRun: true });
  expect(parse(["codes", "pattern", "{yy}", "--server", "w"])).toMatchObject({
    name: "codes tool",
    server: "w",
  });
});
