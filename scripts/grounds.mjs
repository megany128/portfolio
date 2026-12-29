/*
  Paints the grounds: the soft, brushed backdrops that tiles and case-study
  figures sit on. One recipe, a palette each. Run after changing a palette:

    node scripts/grounds.mjs

  Writes public/images/grounds/<name>.webp. The fine grain is not baked in:
  it is laid over in CSS (--texture-grain), so it stays crisp at any size.
  The names here are the ones in src/lib/grounds.ts.
*/
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/* sharp comes with Astro; it is not a dependency of its own. */
const sharp = createRequire(import.meta.resolve("astro"))("sharp");

const W = 1600;
const H = 1200;

/* base, then the paint laid into it: deep, light, a band of another hue, a second light, a mid tone.
   lift and shade are how strongly the brush shows, light and dark. */
const GROUNDS = {
  mist: { paint: ["#a9c5d3", "#93b6c8", "#b9d2dc", "#c9bfd2", "#bcd3dd", "#9dbfcd"], lift: 0.2, shade: 0.13, tint: "0.32 0.45 0.55", seed: 14 },
  rose: { paint: ["#e6c3cc", "#d9a9b8", "#f0d7dc", "#ecc9b6", "#f2dde1", "#deb4c2"], lift: 0.22, shade: 0.1, tint: "0.55 0.3 0.38", seed: 23 },
  sage: { paint: ["#bcd1be", "#a4c0aa", "#d0e0cf", "#d9dab5", "#d4e2d4", "#afc8b4"], lift: 0.2, shade: 0.11, tint: "0.3 0.45 0.34", seed: 31 },
  sand: { paint: ["#edd5b7", "#e3bf98", "#f4e5ce", "#efc6b6", "#f5e8d4", "#e8cba5"], lift: 0.22, shade: 0.1, tint: "0.55 0.4 0.25", seed: 42 },
  lilac: { paint: ["#cbc5e1", "#b5add5", "#dcd8ec", "#e4c8d9", "#dfdbee", "#c0b9db"], lift: 0.2, shade: 0.11, tint: "0.38 0.34 0.56", seed: 57 },
  paper: { paint: ["#edeae4", "#e2ddd4", "#f5f3ee", "#e6e0e8", "#f4f2ec", "#e8e4dc"], lift: 0.26, shade: 0.07, tint: "0.42 0.4 0.36", seed: 64 },
  night: { paint: ["#232e38", "#19222a", "#2f414e", "#3b3653", "#2c3d48", "#253340"], lift: 0.07, shade: 0.2, tint: "0.04 0.06 0.08", seed: 71 },
};

const svg = ({ paint: [base, deep, light, band, light2, mid], lift, shade, tint, seed }) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 608 456" width="${W}" height="${H}">
<defs>
<filter id="paint" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.005 0.008" numOctaves="3" seed="${seed}" result="warp"/><feGaussianBlur in="SourceGraphic" stdDeviation="34" result="soft"/><feDisplacementMap in="soft" in2="warp" scale="150" xChannelSelector="R" yChannelSelector="G"/></filter>
<filter id="lift" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.009 0.028" numOctaves="4" seed="${seed + 7}"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.3 0 0 0 -0.62"/></filter>
<filter id="shade" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.011 0.03" numOctaves="4" seed="${seed + 33}"/><feColorMatrix type="matrix" values="0 0 0 0 ${tint.split(" ")[0]}  0 0 0 0 ${tint.split(" ")[1]}  0 0 0 0 ${tint.split(" ")[2]}  1.3 0 0 0 -0.66"/></filter>
</defs>
<rect width="608" height="456" fill="${base}"/>
<g filter="url(#paint)">
<rect x="-300" y="-300" width="1208" height="1056" fill="${base}"/>
<ellipse cx="60" cy="260" rx="230" ry="270" fill="${deep}"/>
<ellipse cx="500" cy="450" rx="300" ry="120" fill="${light}"/>
<g transform="rotate(-26 430 80)"><ellipse cx="430" cy="80" rx="330" ry="70" fill="${band}"/></g>
<ellipse cx="240" cy="30" rx="200" ry="60" fill="${light2}"/>
<ellipse cx="600" cy="250" rx="120" ry="130" fill="${mid}"/>
</g>
<g transform="rotate(-32 304 228)"><rect x="-200" y="-260" width="1008" height="976" filter="url(#lift)" opacity="${lift}"/><rect x="-200" y="-260" width="1008" height="976" filter="url(#shade)" opacity="${shade}"/></g>
</svg>`;

const out = fileURLToPath(new URL("../public/images/grounds/", import.meta.url));
await mkdir(out, { recursive: true });
for (const [name, ground] of Object.entries(GROUNDS)) {
  const info = await sharp(Buffer.from(svg(ground))).webp({ quality: 82 }).toFile(`${out}${name}.webp`);
  console.log(name, `${Math.round(info.size / 1024)} KB`);
}
