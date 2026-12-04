#!/usr/bin/env node
// READ-ONLY on the project. Turns the manifest (162 slots) into copy-ready prompt batches for ChatGPT's built-in image generation,
// written OUTSIDE the repo to ../design-studio-assets/prompts/. Nothing is uploaded and no service is called.
//   node scripts/design-studio-images/manifest.mjs     (refresh the manifest first)
//   node scripts/design-studio-images/prompts.mjs
import fs from "node:fs"; import path from "node:path";
import { CATEGORIES, EXCLUDED_CATEGORIES } from "./styles.mjs";

const root = new URL("../../../design-studio-assets/", import.meta.url).pathname;
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const out = path.join(root, "prompts"); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });

// Colour rotation: every slot gets its own colour so a batch of ten does not come back as ten near-identical pictures.
const JEWEL = ["deep burgundy", "royal navy blue", "emerald green", "mustard gold", "deep teal", "rich plum", "rose pink", "ivory with gold", "black with gold", "peacock blue", "maroon", "wine red", "saffron orange", "bottle green"];
const PASTEL = ["powder blue", "soft peach", "mint", "lilac", "butter yellow", "blush pink", "sage", "sky blue", "lemon cream"];
const BRIDAL = ["deep red", "maroon", "rose gold", "ivory and gold", "dusty pink", "royal blue", "emerald", "wine", "champagne", "peach gold", "burgundy", "magenta", "teal"];
const palette = (cat) => (cat === "simple-daily-wear-designs" ? PASTEL : cat === "bridal-designs" ? BRIDAL : JEWEL);
const colourFor = (slot, i) => { const p = palette(slot.categorySlug); return p[(i + (slot.categorySlug.length % 5)) % p.length]; };

const slotsOf = (cat) => manifest.slots.filter((s) => s.categorySlug === cat);
const find = (key) => manifest.slots.find((s) => s.slot === key);
const chunks = (arr, max) => { const n = Math.ceil(arr.length / max); const size = Math.ceil(arr.length / n); const r = []; for (let i = 0; i < arr.length; i += size) r.push(arr.slice(i, i + size)); return r; };

const batches = [];
// 0 - calibration: six slots from different kinds, to confirm the prompts give the quality wanted before the full run
batches.push({ id: "00-calibration", title: "Calibration batch (5 images)", slots: ["neck-designs/round-neck", "sleeves-designs/bell-sleeves", "pant-designs/palazzo", "bridal-designs/bridal-lehenga", "kurti-designs/a-line-kurti"].map(find).filter(Boolean) });
const calibrationSlots = new Set(batches[0].slots.map((s) => s.slot));
// Images reassigned from another style (reassignments.json): they get their own intake batch and are not prompted again.
const reassignPath = path.join(root, "reassignments.json");
const reassignments = fs.existsSync(reassignPath) ? JSON.parse(fs.readFileSync(reassignPath, "utf8")).reassignments : [];
const reassigned = new Set(reassignments.map((r) => r.slot));
// category covers
const covers = manifest.slots.filter((s) => s.kind === "category");
chunks(covers, 7).forEach((c, i) => batches.push({ id: `01-covers-${i + 1}`, title: `Category covers ${i + 1}`, slots: c }));
// reassigned images (intake only, no prompt)
for (const [bid, rs] of Object.entries(reassignments.reduce((m, r) => ((m[r.batch] ??= []).push(r), m), {}))) {
  batches.push({ id: bid, title: "Reassigned images (no prompt needed)", reassigned: rs, slots: rs.map((r) => ({ ...find(r.slot), file: r.file })) });
}
// styles
let n = 2;
for (const cat of Object.keys(CATEGORIES).filter((c) => !EXCLUDED_CATEGORIES.includes(c))) {
  // styles already accepted in the calibration batch are not generated again
  const styles = slotsOf(cat).filter((s) => s.kind === "style" && !calibrationSlots.has(s.slot));
  // chunks are cut BEFORE reassigned slots are removed, so batch numbers and the other styles in each batch stay stable
  chunks(styles, 10).map((c) => c.filter((s) => !reassigned.has(s.slot))).forEach((c, i, all) => batches.push({ id: `${String(n++).padStart(2, "0")}-${cat}${all.length > 1 ? `-${i + 1}` : ""}`, title: `${styles[0]?.categoryName ?? cat}${all.length > 1 ? ` (part ${i + 1} of ${all.length})` : ""}`, slots: c }));
}

const fileOf = (s) => `${s.slot.replace("/_cover", "__cover").replace("/", "__")}.png`;
const index = [];
for (const b of batches) {
  if (b.reassigned) { // no prompts: the image already exists; only the intake spec is written
    fs.writeFileSync(path.join(out, `${b.id}.json`), JSON.stringify({ batch: b.id, title: b.title, slots: b.slots.map((s, i) => ({ n: i + 1, slot: s.slot, file: s.file, name: s.name, colour: null })) }, null, 1));
    fs.writeFileSync(path.join(out, `${b.id}.md`), `# Batch ${b.id}: reassigned images\n\nNo prompts. These images were generated for another style and reassigned (see ../reassignments.json):\n\n${b.reassigned.map((r) => `- ${r.slot} <- ${r.fromSlot}: ${r.reason}`).join("\n")}\n`);
    index.push({ batch: b.id, title: b.title, count: b.slots.length });
    continue;
  }
  const lines = [`# Batch ${b.id}: ${b.title}`, "", `${b.slots.length} images. Paste ONE prompt at a time into a ChatGPT chat, so each message produces ONE image. Download each image and save it with the file name shown. Do not edit, crop or add text.`, "", "If a result has text/logos, a green background, a visibly wrong garment, or looks like a cartoon, ask ChatGPT to regenerate that single image (see README for a one-line retry phrase).", ""];
  const meta = [];
  b.slots.forEach((s, i) => {
    const colour = colourFor(s, i + (b.id.charCodeAt(b.id.length - 1) % 3));
    // covers already name their own colour; style images get a rotated main colour
    const text = s.kind === "category" ? s.brief : `${s.brief} Main colour: ${colour}.`;
    lines.push(`## ${String(i + 1).padStart(2, "0")}. ${s.name}${s.kind === "category" ? " (category cover)" : ` (${s.categoryName})`}`, `Save as: \`${fileOf(s)}\``, "", "```", `Create a photorealistic image: ${text}`, "```", "");
    meta.push({ n: i + 1, slot: s.slot, file: fileOf(s), name: s.name, colour });
  });
  fs.writeFileSync(path.join(out, `${b.id}.md`), lines.join("\n"));
  fs.writeFileSync(path.join(out, `${b.id}.json`), JSON.stringify({ batch: b.id, title: b.title, slots: meta }, null, 1));
  index.push({ batch: b.id, title: b.title, count: b.slots.length });
}

const total = new Set(batches.slice(1).flatMap((b) => b.slots.map((s) => s.slot))).size;
fs.writeFileSync(path.join(out, "README.md"), `# Design Studio image prompts

Generated from the live Design Studio structure: ${manifest.summary.categories} categories, ${manifest.summary.styles} styles. ${total} unique slots in ${batches.length - 1} production batches, plus a 5-image calibration batch.

## How to work
1. Start with \`00-calibration.md\`. Generate the 6 images, save them into \`../inbox/00-calibration/\` with the file names shown, and tell me. I check them and, if needed, retune the prompt before the full run.
2. For every other batch: generate and save into \`../inbox/<batch-id>/\` (same file names). I run the intake, review a contact sheet, and send you the preview for approval. Rejected images get a retry prompt.
3. Nothing is uploaded or saved to the live site until you approve the whole collection and authorise the upload.

## Tips for ChatGPT
- One prompt per message gives the most faithful result. Use a fresh message for each image (keep the chat if it stays consistent).
- Ask for the portrait (tall) size. The intake crops it to 4:5 and resizes to 1200x1500.
- Retry phrase: "Regenerate this exact image, photorealistic, no text or logos, warm ivory background, <what was wrong, e.g. neckline must be a deep V>."
- Do not mix styles: a boat neck must not look like a round neck. If two results look alike, regenerate one with a different colour.

## AI-generated images
These are AI-generated styling/stitching references, not photographs of customers' garments. The website and app already label them as "Style reference for inspiration" and customers are told the garment is stitched to their own measurements and fabric.

## Batches
${index.map((i) => `- \`${i.batch}.md\`: ${i.title} (${i.count})`).join("\n")}
`);
console.log(`${batches.length} batches written to ${out}`); for (const i of index) console.log(`${i.batch}\t${i.count}\t${i.title}`);
