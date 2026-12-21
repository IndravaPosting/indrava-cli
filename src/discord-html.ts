// Turns the SDK's preview page into a picture through an installed Chrome.
import { execFileSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { UsageError } from "#/args-error.ts";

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
