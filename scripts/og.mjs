// Photographs the share images into public/og, each 1200 × 630: every case
// study's banner (drawn at /og/<slug>, see src/pages/og/[key].astro) and the
// home page for the site's own. Run with the dev server up:
//   node scripts/og.mjs [outDir]
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const ORIGIN = process.env.OG_ORIGIN ?? "http://localhost:4321";
const OUT = resolve(process.argv[2] ?? "public/og");
const SHOTS = [
  { key: "site", path: "/" },
  { key: "gcal-wrapped", path: "/og/gcal-wrapped" },
  { key: "splunk", path: "/og/splunk" },
  { key: "lingofable", path: "/og/lingofable" },
];
/* Left out of the picture: the dev toolbar, the pet, the cursor, and the hour and place in the rail. */
const HIDE = "astro-dev-toolbar, [data-site-pet], [data-site-cursor], .rail__clock { display: none !important; }";

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.OG_CHROME });
// Reduced motion holds every clip on its still, so nothing is caught mid-frame.
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
for (const { key, path } of SHOTS) {
  await page.goto(ORIGIN + path, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: HIDE });
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode().catch(() => {}))));
  await page.waitForTimeout(600);
  const file = resolve(OUT, `${key}.jpg`);
  await page.screenshot({ path: file, type: "jpeg", quality: 88 });
  console.log(file);
}
await browser.close();
