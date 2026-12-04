#!/usr/bin/env node
// OPTIONAL paid image generation for one batch. Off by default: without --execute AND DS_IMAGE_CONFIRM_SPEND=YES it only prints a plan and spends nothing.
// Images land in inbox/<batch>/ and then go through the same import/intake validation as manual images; nothing is accepted automatically.
//   DS_IMAGE_PROVIDER=openai DS_IMAGE_MODEL=<model> DS_IMAGE_COST_PER_IMAGE_USD=<price> DS_IMAGE_MAX_SPEND_USD=<lifetime cap> DS_IMAGE_API_KEY=... \
//   node scripts/design-studio-images/generate.mjs --batch 03-neck-designs-2 [--only slot,slot] [--limit N] [--replace slot] [--force] [--execute] [--no-validate]
// Safeguards: lifetime spend cap, per-run image cap (DS_IMAGE_MAX_PER_RUN, default 10), cost reserved before each request, stop at the first
// failure (no automatic retries), accepted images and existing inbox files are never regenerated unless you say so, Handwork is never generated.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { assetsRoot, loadBatches, promptTexts, excludedReason, stemOf } from "./lib/batches.mjs"; import { readConfig, reserve, totalSpent } from "./lib/spend.mjs";

const argv = process.argv.slice(2); const val = (k) => { const i = argv.indexOf(k); return i > -1 ? argv[i + 1] : undefined; }; const has = (k) => argv.includes(k);
const list = (s) => (s ?? "").split(",").filter(Boolean);

export async function runGenerate({ batch, only = [], limit, replace = [], force = false, execute = false, validate = true, log = console.log }) {
  const root = assetsRoot(); const cfg = readConfig(); const b = loadBatches(root).find((x) => x.id === batch); if (!b) throw new Error(`unknown batch "${batch}"`);
  const texts = promptTexts(batch, root); const dir = path.join(root, "inbox", batch);
  const have = (f) => fs.existsSync(dir) && fs.readdirSync(dir).some((n) => stemOf(n).toLowerCase() === stemOf(f).toLowerCase());
  const plan = []; const skipped = [];
  for (const s of b.slots) {
    if (only.length && !only.includes(s.slot)) continue;
    if (excludedReason(stemOf(s.file))) { skipped.push(`${s.slot}: excluded service`); continue; }
    if (!texts[s.file]) { skipped.push(`${s.slot}: no prompt text`); continue; }
    if (fs.existsSync(path.join(root, "final", `${s.slot}.webp`)) && !replace.includes(s.slot)) { skipped.push(`${s.slot}: already accepted`); continue; }
    if (have(s.file) && !force) { skipped.push(`${s.slot}: file already in inbox (use --force to regenerate)`); continue; }
    plan.push(s);
  }
  const cap = Math.min(cfg.maxPerRun, limit ?? Infinity); const spent = totalSpent(); const room = Math.max(0, Math.floor((cfg.maxSpend - spent + 1e-9) / cfg.costPerImage));
  const n = Math.min(plan.length, cap, room); const todo = plan.slice(0, n);
  log(`Provider ${cfg.provider} / model ${cfg.model}: ${plan.length} image(s) eligible, this run ${n} (per-run cap ${cfg.maxPerRun}, budget room ${room}).`);
  log(`Estimated cost this run: $${(n * cfg.costPerImage).toFixed(2)} at $${cfg.costPerImage}/image. Spent so far (ledger): $${spent.toFixed(2)} of $${cfg.maxSpend} cap.`);
  for (const s of skipped) log(`  skip ${s}`); for (const s of todo) log(`  will generate ${s.slot}`);
  const out = { planned: todo.map((s) => s.slot), generated: [], failed: null, skipped, spentBefore: spent, executed: false };
  if (!execute || !cfg.confirmed) { log(execute ? "\nNOT executed: set DS_IMAGE_CONFIRM_SPEND=YES to allow spending." : "\nPlan only. Nothing was generated or spent. Add --execute (and DS_IMAGE_CONFIRM_SPEND=YES) to run."); return out; }
  if (!cfg.apiKey) throw new Error("no API key: set DS_IMAGE_API_KEY");
  const provider = await import(`./providers/${cfg.provider}.mjs`); out.executed = true; fs.mkdirSync(dir, { recursive: true });
  for (const s of todo) {
    if (totalSpent() + cfg.costPerImage > cfg.maxSpend + 1e-9) { log("Spend cap reached: stopping."); break; }
    const done = reserve({ batch, slot: s.slot, provider: cfg.provider, model: cfg.model, usd: cfg.costPerImage });
    try { const bytes = await provider.generate({ prompt: texts[s.file], model: cfg.model, size: cfg.size, quality: cfg.quality, apiKey: cfg.apiKey, baseUrl: cfg.baseUrl }); const dest = path.join(dir, stemOf(s.file) + ".png");
      if (fs.existsSync(dest)) { fs.mkdirSync(path.join(dir, "_replaced"), { recursive: true }); fs.renameSync(dest, path.join(dir, "_replaced", `${Date.now()}-${path.basename(dest)}`)); }
      fs.writeFileSync(dest, bytes); done("ok"); out.generated.push(s.slot); log(`  generated ${s.slot}`); }
    catch (e) { done("failed"); out.failed = { slot: s.slot, error: e.message }; log(`  FAILED ${s.slot}: ${e.message}\n  Stopped (no automatic retry). The cost was kept in the ledger as a precaution.`); break; }
  }
  log(`Generated ${out.generated.length}. Ledger total: $${totalSpent().toFixed(2)} of $${cfg.maxSpend}.`);
  if (validate && out.generated.length) { const { runImport, print } = await import("./import.mjs"); print(await runImport({ source: null, flags: new Set(), val: { batch } })); }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (!val("--batch")) { console.error("Usage: generate.mjs --batch <id> [--only slot,slot] [--limit N] [--replace slot] [--force] [--execute] [--no-validate]\nConfiguration is read from DS_IMAGE_* environment variables (see the header of this file)."); process.exit(1); }
  runGenerate({ batch: val("--batch"), only: list(val("--only")), limit: val("--limit") ? +val("--limit") : undefined, replace: list(val("--replace")), force: has("--force"), execute: has("--execute"), validate: !has("--no-validate") })
    .then((o) => process.exit(o.failed ? 1 : 0)).catch((e) => { console.error(`Error: ${e.message}`); process.exit(1); });
}
