#!/usr/bin/env node
// Intake for one prompt batch. Reads ../design-studio-assets/inbox/<batch>/ (files named like the prompts say), checks every image,
// crops to 4:5, resizes to 1200x1500 WebP (<= 400 KB), writes ../design-studio-assets/final/<category>/<style>.webp and a labelled contact sheet.
// Local files only: nothing is uploaded, no database or API is touched.
//   node scripts/design-studio-images/intake.mjs <batch-id>            e.g. 00-calibration
//   node scripts/design-studio-images/intake.mjs <batch-id> --dry      validate and build the sheet, write no final files
// Opt-in safety flags (used by import.mjs): --keep-existing never overwrites an accepted final/ image; --replace slot,slot lists the exceptions.
// Optional per-image crop shift: inbox/<batch>/adjust.json  {"neck-designs__round-neck": -0.1}  (-1..1; negative = keep more of the top)
import fs from "node:fs"; import path from "node:path"; import sharp from "sharp";

// DS_ASSETS_ROOT lets tests/automation point at another assets tree; unset = the real ../design-studio-assets/ (unchanged behaviour).
const root = process.env.DS_ASSETS_ROOT ? path.resolve(process.env.DS_ASSETS_ROOT) + "/" : new URL("../../../design-studio-assets/", import.meta.url).pathname;
const batch = process.argv[2]; const dry = process.argv.includes("--dry");
if (!batch || batch.startsWith("--")) { console.error("Usage: intake.mjs <batch-id> [--dry] [--by-order] [--skip slot,slot]"); process.exit(1); }
const spec = JSON.parse(fs.readFileSync(path.join(root, "prompts", `${batch}.json`), "utf8"));
const inbox = path.join(root, "inbox", batch); if (!fs.existsSync(inbox)) { console.error(`Missing ${inbox}`); process.exit(1); }
const finalDir = path.join(root, "final"); const previewDir = path.join(root, "preview"); fs.mkdirSync(previewDir, { recursive: true });
const adjust = fs.existsSync(path.join(inbox, "adjust.json")) ? JSON.parse(fs.readFileSync(path.join(inbox, "adjust.json"), "utf8")) : {};

// --allow-duplicate slot,slot: a near-duplicate flag a person has reviewed and judged a false positive (becomes a NOTE, not a block).
const adArg = process.argv.indexOf("--allow-duplicate"); const allowDup = new Set(adArg > -1 ? (process.argv[adArg + 1] ?? "").split(",").filter(Boolean) : []);

const W = 1200, H = 1500, MAX_BYTES = 400 * 1024, EXT = /\.(png|jpe?g|webp)$/i;
const files = fs.readdirSync(inbox).filter((f) => EXT.test(f));
const byStem = new Map(files.map((f) => [f.replace(EXT, "").toLowerCase(), f]));
// --by-order: files that kept their ChatGPT name ("ChatGPT Image ... -3.png") fill the still-missing slots in prompt order, sorted by the
// trailing -N then by name. The mapping is printed and stored in the report, and MUST be confirmed on the contact sheet before approval.
const mapped = {};
if (process.argv.includes("--by-order")) {
  const wanted = spec.slots.map((s) => s.file.replace(/\.png$/, "").toLowerCase());
  const loose = files.filter((f) => !wanted.includes(f.replace(EXT, "").toLowerCase())).sort((a, b) => (+(a.match(/-(\d+)\.\w+$/)?.[1] ?? 1e9)) - (+(b.match(/-(\d+)\.\w+$/)?.[1] ?? 1e9)) || a.localeCompare(b));
  for (const stem of wanted) if (!byStem.has(stem) && loose.length) { const f = loose.shift(); byStem.set(stem, f); mapped[stem] = f; }
}

const dhash = async (buf) => { const { data } = await sharp(buf).greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true }); let h = ""; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) h += data[y * 9 + x] > data[y * 9 + x + 1] ? "1" : "0"; return h; };
const ham = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d; };

// hashes of images already accepted (other batches), to catch duplicates across the whole collection
const known = new Map();
const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
for (const f of walk(finalDir)) if (f.endsWith(".webp")) known.set(path.relative(finalDir, f).replace(/\.webp$/, ""), await dhash(fs.readFileSync(f)));

const results = [];
for (const s of spec.slots) {
  const stem = s.file.replace(/\.png$/, "");
  const r = { n: s.n, slot: s.slot, name: s.name, file: byStem.get(stem.toLowerCase()) ?? null, flags: [], ok: false };
  results.push(r);
  if (!r.file) { r.flags.push("MISSING: file not found"); continue; }
  let src = fs.readFileSync(path.join(inbox, r.file));
  // adjust.json value may also be {left,top,width,height,bias?}: use only that region of the source (e.g. one panel of a collage); the file itself is never altered
  const adj = adjust[stem]; const region = adj && typeof adj === "object" ? adj : null; if (region) src = await sharp(src).extract({ left: region.left, top: region.top, width: region.width, height: region.height }).toBuffer();
  const bias = region ? (region.bias ?? 0) : (adj ?? 0);
  const meta = await sharp(src).metadata(); r.source = `${meta.width}x${meta.height}`;
  if (!meta.width || meta.width < 800) { r.flags.push(`LOW-RES: ${meta.width}px wide (need >= 800)`); continue; }
  const ratio = meta.width / meta.height; if (ratio > 0.9) r.flags.push(`WRONG ORIENTATION: ${ratio.toFixed(2)} (need a tall portrait)`);
  // crop to 4:5 (height trimmed from top/bottom, shifted by the optional bias)
  let width = meta.width, height = meta.height, left = 0, top = 0;
  if (width / height < 0.8) { height = Math.round(width * 1.25); const room = meta.height - height; top = Math.round(room / 2 + bias * room / 2); top = Math.max(0, Math.min(room, top)); }
  else if (width / height > 0.8) { width = Math.round(height * 0.8); left = Math.round((meta.width - width) / 2); }
  const cropped = await sharp(src).rotate().extract({ left, top, width, height }).resize(W, H, { fit: "fill" }).toBuffer();
  // checks on the cropped picture
  const stats = await sharp(cropped).stats(); const mean = (stats.channels[0].mean + stats.channels[1].mean + stats.channels[2].mean) / 3;
  if (mean < 60 || mean > 238) r.flags.push(`EXPOSURE: mean brightness ${mean.toFixed(0)}`);
  const lap = await sharp(cropped).greyscale().resize(400, 500).convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0] }).stats(); const sharpness = lap.channels[0].stdev; r.sharpness = +sharpness.toFixed(1);
  if (sharpness < 4) r.flags.push(`SOFT: sharpness ${sharpness.toFixed(1)}`);
  // green background: look at a 6% frame around the border only (a green garment in the middle is fine)
  const edge = await sharp(cropped).resize(100, 125, { fit: "fill" }).raw().toBuffer(); let green = 0, total = 0;
  for (let y = 0; y < 125; y++) for (let x = 0; x < 100; x++) { if (x > 6 && x < 94 && y > 8 && y < 117) continue; const i = (y * 100 + x) * 3; total++; if (edge[i + 1] > edge[i] + 25 && edge[i + 1] > edge[i + 2] + 25) green++; }
  if (green / total > 0.25) r.flags.push(`GREEN BACKGROUND: ${(100 * green / total).toFixed(0)}% of the border`);
  // encode, stepping quality down until it fits
  let q = 86, out; do { out = await sharp(cropped).webp({ quality: q, effort: 5 }).toBuffer(); q -= 4; } while (out.length > MAX_BYTES && q > 50);
  r.kb = Math.round(out.length / 1024); if (out.length > MAX_BYTES) r.flags.push(`TOO BIG: ${r.kb} KB`);
  // duplicates
  const h = await dhash(out); r.hash = h;
  const dupFlag = (t) => r.flags.push(allowDup.has(s.slot) ? `NOTE: near-duplicate ${t} (reviewed, allowed)` : `DUPLICATE of ${t}`);
  for (const [k, kh] of known) if (k !== s.slot.replace("/", "/") && ham(h, kh) <= 8) dupFlag(`${k} (distance ${ham(h, kh)})`);
  for (const o of results) if (o !== r && o.hash && ham(h, o.hash) <= 8) dupFlag(`${o.slot} in this batch (distance ${ham(h, o.hash)})`);
  r.ok = !r.flags.some((f) => /^(MISSING|LOW-RES|WRONG|TOO BIG|DUPLICATE|GREEN)/.test(f));
  r.out = out; r.cropped = cropped;
}

// write finals (only images with no blocking flag; soft flags still need a human look and are shown on the sheet)
// --skip <slot,slot>: images that failed visual review stay out of final/ (e.g. --skip neck-designs/pot-neck)
const skipArg = process.argv.indexOf("--skip"); const skip = new Set(skipArg > -1 ? (process.argv[skipArg + 1] ?? "").split(",").filter(Boolean) : []);
for (const r of results) if (skip.has(r.slot)) { r.skipped = true; r.flags.push("HELD: not accepted after visual review"); }
const keepExisting = process.argv.includes("--keep-existing");
const repArg = process.argv.indexOf("--replace"); const replace = new Set(repArg > -1 ? (process.argv[repArg + 1] ?? "").split(",").filter(Boolean) : []);
if (!dry) for (const r of results) if (r.ok && r.out && !r.skipped) {
  const dest = path.join(finalDir, `${r.slot}.webp`);
  if (keepExisting && fs.existsSync(dest) && !replace.has(r.slot)) { r.kept = true; continue; } // already accepted: left untouched
  fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, r.out); r.written = true;
}

// contact sheet: 5 columns, large labelled tiles so details can be judged
const TW = 380, TH = 475, LB = 64, COLS = 5, rows = Math.ceil(spec.slots.length / COLS);
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const label = (r) => Buffer.from(`<svg width="${TW}" height="${LB}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#1b1612"/><text x="10" y="24" font-family="DejaVu Sans, Arial" font-size="17" font-weight="bold" fill="#f3e3b3">${String(r.n).padStart(2, "0")}  ${esc(r.name.slice(0, 30))}</text><text x="10" y="48" font-family="DejaVu Sans, Arial" font-size="13" fill="${r.flags.length ? "#ff9d8a" : "#9ad9a0"}">${esc(r.flags.length ? r.flags[0].slice(0, 46) : `OK  ${r.kb} KB`)}</text></svg>`);
const comps = [];
for (let i = 0; i < results.length; i++) {
  const r = results[i]; const x = (i % COLS) * TW, y = Math.floor(i / COLS) * (TH + LB);
  const tile = r.cropped ? await sharp(r.cropped).resize(TW, TH, { fit: "cover" }).jpeg({ quality: 88 }).toBuffer() : await sharp({ create: { width: TW, height: TH, channels: 3, background: "#3a2f2a" } }).jpeg().toBuffer();
  comps.push({ input: tile, left: x, top: y }, { input: label(r), left: x, top: y + TH });
}
const sheet = path.join(previewDir, `batch-${batch}.jpg`);
await sharp({ create: { width: COLS * TW, height: rows * (TH + LB), channels: 3, background: "#1b1612" } }).composite(comps).jpeg({ quality: 86 }).toFile(sheet);

const unmatched = files.filter((f) => !results.some((r) => r.file === f) && f !== 'intake-report.json');
for (const [k, v] of Object.entries(mapped)) console.log(`  mapped by order: ${v} -> ${k}`);
const report = { batch, mappedByOrder: mapped, at: new Date().toISOString(), dry, expected: spec.slots.length, accepted: results.filter((r) => r.ok).length, withFlags: results.filter((r) => r.flags.length).length, unmatched, results: results.map(({ out, cropped, hash, ...r }) => r) };
fs.writeFileSync(path.join(root, "inbox", batch, "intake-report.json"), JSON.stringify(report, null, 1));
console.log(`${batch}: expected ${report.expected}, found ${report.expected - results.filter((r) => !r.file).length}, accepted ${report.accepted}, flagged ${report.withFlags}${unmatched.length ? `, unmatched files: ${unmatched.join(", ")}` : ""}`);
for (const r of results) if (r.flags.length) console.log(`  ${String(r.n).padStart(2, "0")} ${r.slot}: ${r.flags.join(" | ")}`);
console.log(`contact sheet: ${sheet}`);
