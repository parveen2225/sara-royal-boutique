#!/usr/bin/env node
// READ-ONLY. Contact sheets of the CURRENT category covers and style images (from manifest.json), with a red badge on every image that is
// shared by several styles. Output: design-studio-assets/preview/current-<category>.jpg and current-ALL.jpg
import fs from "node:fs"; import { createRequire } from "node:module";
const require = createRequire(new URL("../../package.json", import.meta.url)); const sharp = require("sharp");
const root = new URL("../../../design-studio-assets/", import.meta.url).pathname; const man = JSON.parse(fs.readFileSync(root + "manifest.json", "utf8")); const base = man.source;
const cache = new Map(); const load = async (u) => { if (cache.has(u)) return cache.get(u); const url = /^https?:/.test(u) ? u : base + u; const b = Buffer.from(await (await fetch(url)).arrayBuffer()); cache.set(u, b); return b; };
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
fs.mkdirSync(root + "preview", { recursive: true }); const cats = [...new Set(man.slots.map((s) => s.categorySlug))]; const tile = 210, th = 262, lab = 40, gap = 10, cols = 7; const sheets = [];
for (const c of cats) {
  const slots = man.slots.filter((s) => s.categorySlug === c); const rows = Math.ceil(slots.length / cols); const W = cols * (tile + gap) + gap, H = rows * (th + lab + gap) + gap + 34; const comps = [];
  comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="34"><text x="12" y="24" font-family="sans-serif" font-size="20" font-weight="700" fill="#111">${esc(slots[0].categoryName ?? slots[0].name)} — current images (red = shared with other styles)</text></svg>`), left: 0, top: 0 });
  for (let i = 0; i < slots.length; i++) { const s = slots[i]; const x = gap + (i % cols) * (tile + gap), y = 34 + gap + Math.floor(i / cols) * (th + lab + gap);
    const img = await sharp(await load(s.current)).resize(tile, th, { fit: "cover" }).jpeg({ quality: 70 }).toBuffer(); comps.push({ input: img, left: x, top: y });
    const bad = s.sharedBy > 1; comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tile}" height="${lab}"><text x="4" y="16" font-family="sans-serif" font-size="13" font-weight="600" fill="#111">${esc(s.kind === "category" ? "COVER" : s.name)}</text><text x="4" y="33" font-family="sans-serif" font-size="12" fill="${bad ? "#c00" : "#080"}">${bad ? `image used by ${s.sharedBy} items` : "unique image"}</text></svg>`), left: x, top: y + th });
    if (bad) comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tile}" height="${th}"><rect x="1" y="1" width="${tile - 2}" height="${th - 2}" fill="none" stroke="#d00" stroke-width="4"/></svg>`), left: x, top: y }); }
  const file = `${root}preview/current-${c}.jpg`; await sharp({ create: { width: W, height: H, channels: 3, background: "#fff" } }).composite(comps).jpeg({ quality: 78 }).toFile(file); sheets.push(file); console.log(c, slots.length);
}
console.log("sheets:", sheets.length);
