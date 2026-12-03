#!/usr/bin/env node
// READ-ONLY progress board for the image collection: accepted images in ../design-studio-assets/final/ against the 162 manifest slots.
//   node scripts/design-studio-images/status.mjs
import fs from "node:fs"; import path from "node:path";
const root = new URL("../../../design-studio-assets/", import.meta.url).pathname;
const m = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const have = (s) => fs.existsSync(path.join(root, "final", `${s.slot}.webp`));
const cats = [...new Set(m.slots.map((s) => s.categorySlug))]; let tot = 0, done = 0;
console.log("Category".padEnd(28), "Cover".padEnd(7), "Styles".padEnd(9), "Missing");
for (const c of cats) {
  const sl = m.slots.filter((s) => s.categorySlug === c), cover = sl.find((s) => s.kind === "category"), st = sl.filter((s) => s.kind === "style");
  const ok = st.filter(have).length; tot += sl.length; done += sl.filter(have).length;
  console.log(c.padEnd(28), (have(cover) ? "yes" : "no").padEnd(7), `${ok}/${st.length}`.padEnd(9), st.length - ok + (have(cover) ? 0 : 1));
}
console.log(`\nAccepted ${done}/${tot} (${tot - done} remaining)`);
const batches = fs.readdirSync(path.join(root, "prompts")).filter((f) => f.endsWith(".json")).map((f) => f.replace(".json", ""));
console.log("\nBatch".padEnd(34), "inbox", " accepted");
for (const b of batches) { const sp = JSON.parse(fs.readFileSync(path.join(root, "prompts", `${b}.json`), "utf8")); const d = path.join(root, "inbox", b); const inb = fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).length : 0; console.log(b.padEnd(33), `${inb}/${sp.slots.length}`.padEnd(7), `${sp.slots.filter((s) => fs.existsSync(path.join(root, "final", `${s.slot}.webp`))).length}/${sp.slots.length}`); }
