// `campaign create -i`: choices one by one, then the plan (a dry run), then one yes.
import { createInterface } from "node:readline/promises";
import { type Api, type CampaignCmd, list, type Result } from "#/campaign-args.ts";
import { create } from "#/campaign-create.ts";
import { loadPresets } from "#/campaign-presets.ts";

export async function interactive(c: CampaignCmd, api: Api, apiUrl: string): Promise<Result> {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const ask = async (q: string, d = "") =>
    (await rl.question(d ? `${q} [${d}]: ` : `${q}: `)).trim() || d;
  // a closed set: the answer must be one of the options (or empty for the default)
  const choose = async (q: string, options: string[], d = "") => {
    for (;;) {
      const a = await ask(`${q} (${options.join("/")})`, d);
      if (!a || options.includes(a)) return a || undefined;
      console.error(`  pick one of: ${options.join(", ")}`);
    }
  };
  try {
    const o = c.o;
    const presets = Object.keys(loadPresets().presets);
    if (presets.length) o.preset = (await choose("Preset", presets, o.preset)) ?? undefined;
    o.file = await ask("Broadcast file", o.file);
    o.name = (await ask("Campaign name (empty: from the file)", o.name)) || undefined;
    o.tz =
      (await ask("Time zone", o.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone)) ||
      undefined;
    o.at = (await ask('Start ("tomorrow 6pm", "dec 22 9am", "+2d")', o.at)) || undefined;
    o.hold =
      (await ask("Hold servers (names, @tag or @alias, comma list; empty: none)", o.hold)) ||
      undefined;
    if (o.hold) {
      o.until = (await ask("Held until (empty: until released)", o.until)) || undefined;
      o["on-release"] = await choose(
        "When the hold ends",
        ["send", "skip", "ask"],
        o["on-release"] ?? "send",
      );
    }
    o.confirm =
      (await ask(
        "Ask me first before (start, late-waves, edits, replies, end, all; empty: never)",
        o.confirm,
      )) || undefined;
    if (o.confirm) {
      o.lead = (await ask("Ask how long ahead", o.lead ?? "1h")) || undefined;
      o["on-timeout"] = await choose(
        "If nobody answers",
        ["hold", "send", "cancel"],
        o["on-timeout"] ?? "hold",
      );
    }
    o.spread =
      (await ask("Spread the sends over (10m; empty: all at once)", o.spread)) || undefined;
    o.notify = list(
      await ask("Notify (discord:x, email:x, webhook:x, push; comma list)", o.notify?.join(",")),
    );
    const plan = await create({ ...c, dryRun: true }, api, apiUrl);
    console.error(JSON.stringify(plan.made, null, 2));
    console.error(`(times in ${plan.tz})`);
    if (!/^y/i.test(await ask("Create it? (y/N)")))
      return { data: plan.made, lines: ["Not created"] };
    const done = await create({ ...c, dryRun: false }, api, apiUrl);
    return { data: done.made, lines: [`Created ${done.made.name ?? done.made.id}`] };
  } finally {
    rl.close();
  }
}
