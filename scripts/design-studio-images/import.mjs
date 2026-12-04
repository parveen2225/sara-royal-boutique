#!/usr/bin/env node
// Local import automation for the Design Studio image workflow. Takes generated images from a ZIP / folder / https URL / rclone
// remote / ChatGPT export, identifies the batch, matches files to the expected names, copies them into inbox/<batch>/ and runs the
// EXISTING intake.mjs (validation, 4:5 crop, WebP, duplicate check, contact sheet). Nothing is uploaded, no database or API is
// touched, and an accepted image in final/ is never changed unless you name its slot with --replace.
//
//   node scripts/design-studio-images/import.mjs <source> [options]       stage + validate (writes NO final images)
//   node scripts/design-studio-images/import.mjs --batch <id> --accept [--hold slot,slot]   approve a staged batch -> final/
// Sources: <folder> | <file>.zip | <image> | https://host/file.zip | rclone:<remote>:<path> | chatgpt-export:<zip|folder> | --drop
// Options: --batch <id>  --by-order  --prefer newest|largest  --replace slot,slot  --hold slot,slot  --allow-duplicate slot  --hold-note "text"  --accept  --confirm-order
//          --dry-run (plan only)  --drop  --watch [--interval s]  --keep-staging  --json
import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process"; import { fileURLToPath } from "node:url";
import { assetsRoot, loadBatches, promptTexts, retryHint, sha256, stamp, stemOf } from "./lib/batches.mjs";
import { buildIndex, matchFile, pickBest, orderKey } from "./lib/match.mjs";
import { resolveSource } from "./lib/sources.mjs"; import { resolveChatGptExport } from "./lib/chatgpt-export.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VALUE = new Set(["--batch", "--prefer", "--replace", "--hold", "--interval", "--allow-duplicate", "--hold-note"]);

export function parseArgs(argv) {
  const o = { source: null, flags: new Set(), val: {} };
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a.startsWith("--")) { if (VALUE.has(a)) o.val[a.slice(2)] = argv[++i]; else o.flags.add(a.slice(2)); } else if (!o.source) o.source = a; else throw new Error(`unexpected argument: ${a}`); }
  return o;
}
const list = (s) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

function snapFinals(root) {
  const m = new Map(); const walk = (d) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const a = path.join(d, e.name); if (e.isDirectory()) walk(a); else if (e.name.endsWith(".webp")) m.set(path.relative(path.join(root, "final"), a), sha256(fs.readFileSync(a))); } };
  walk(path.join(root, "final")); return m;
}

// never print a URL query (signed links carry credentials)
const display = (s) => { if (!s || !/^https?:/i.test(s)) return s; try { const u = new URL(s); return u.origin + u.pathname; } catch { return "(url)"; } };
const inboxFiles = (root, b) => { const d = path.join(root, "inbox", b); return fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name) : []; };

function batchFromLabel(label, batches) {
  const x = label.toLowerCase().replace(/\.(zip|png|jpe?g|webp)$/, "").replace(/[-_ ](images?|imgs?|pngs?|batch)$/, "").trim();
  return batches.find((b) => b.id === x)?.id ?? null;
}

// Runs one import / accept pass. Returns a summary object (also written to import-reports/).
export async function runImport(o) {
  const root = assetsRoot(); const batches = loadBatches(root); const index = buildIndex(batches); const F = o.flags;
  const accept = F.has("accept"), dry = F.has("dry-run"), replace = new Set(list(o.val.replace)), hold = list(o.val.hold);
  const forced = o.val.batch ?? null; if (forced && !batches.some((b) => b.id === forced)) throw new Error(`unknown batch "${forced}". Known: ${batches.map((b) => b.id).join(", ")}`);
  if (accept && dry) throw new Error("--accept and --dry-run cannot be combined");
  const source = o.source ?? (F.has("drop") ? (process.env.DS_DROP_DIR || path.join(root, "drop")) : null);
  if (!source && !forced) throw new Error("give a source (folder, .zip, URL, rclone:remote:path, chatgpt-export:path), or --drop, or --batch <id> --accept");
  if (F.has("drop") && !o.source) fs.mkdirSync(source, { recursive: true });
  const before = snapFinals(root); const at = stamp(); const state = path.join(root, "_state"); const staging = path.join(state, `staging-${at}`);
  const out = { holdNote: o.val["hold-note"] ?? "", at, source: display(source), accept, dry, imported: [], skippedAccepted: [], rejected: [], unmatched: [], conflicts: [], notes: [], batches: [], mappedByOrder: [] };
  const touched = new Set(forced ? [forced] : []);
  try {
    if (source) {
      let src;
      if (/^chatgpt-export:/i.test(source)) src = await resolveChatGptExport(source.slice("chatgpt-export:".length), staging, batches, root); else src = await resolveSource(source, staging);
      out.sourceKind = src.kind; out.notes.push(...src.skipped.map((s) => `ignored: ${s}`));
      const hint = forced ?? batchFromLabel(src.label, batches); out.batchHint = hint;
      // 1. match every file by name
      const per = new Map(); const loose = [];
      for (const f of src.files) {
        const buf = fs.readFileSync(f.abs); const c = { ...f, hash: sha256(buf) }; const m = matchFile(f.name, index);
        if (m.status === "excluded") out.rejected.push({ file: f.name, reason: m.reason });
        else if (m.status === "ambiguous") out.rejected.push({ file: f.name, reason: `${m.reason}: rename it to one of ${m.options.join(" / ")}` });
        else if (m.status === "unmatched") loose.push(c);
        else if (forced && m.entry.batch !== forced) out.rejected.push({ file: f.name, reason: `belongs to batch ${m.entry.batch}, not ${forced}` });
        else { c.via = m.via; (per.get(m.entry.file) ?? per.set(m.entry.file, { entry: m.entry, cands: [] }).get(m.entry.file)).cands.push(c); }
      }
      // 2. optional: ChatGPT-named files fill the still-missing slots of ONE batch in creation order (needs confirmation)
      if (F.has("by-order") && loose.length) {
        if (!hint) throw new Error("--by-order needs a batch: pass --batch <id> (or name the ZIP/folder after the batch)");
        const b = batches.find((x) => x.id === hint);
        const targets = b.slots.filter((s) => !per.has(s.file) && !before.has(`${s.slot}.webp`) && !inboxFiles(root, b.id).some((n) => stemOf(n).toLowerCase() === stemOf(s.file).toLowerCase()));
        loose.sort((a, z) => orderKey(a) - orderKey(z) || a.name.localeCompare(z.name));
        for (const s of targets) { const c = loose.shift(); if (!c) break; c.via = "by-order"; per.set(s.file, { entry: { batch: b.id, slot: s.slot, file: s.file }, cands: [c] }); out.mappedByOrder.push({ file: c.name, slot: s.slot }); }
      }
      out.unmatched = loose.map((c) => c.name);
      // 3. one image per slot; never touch an accepted final unless --replace names it
      for (const { entry, cands } of per.values()) {
        const { pick, conflict, pool } = pickBest(cands, o.val.prefer);
        if (conflict) { out.conflicts.push({ slot: entry.slot, files: pool.map((c) => c.name), fix: "re-run with --prefer newest or --prefer largest, or delete the unwanted file" }); continue; }
        if (before.has(`${entry.slot}.webp`) && !replace.has(entry.slot)) { out.skippedAccepted.push(entry.slot); continue; }
        const dir = path.join(root, "inbox", entry.batch); const ext = path.extname(pick.name).toLowerCase() || ".png"; const dest = path.join(dir, stemOf(entry.file) + ext);
        const existing = inboxFiles(root, entry.batch).filter((n) => stemOf(n).toLowerCase() === stemOf(entry.file).toLowerCase());
        const same = existing.some((n) => sha256(fs.readFileSync(path.join(dir, n))) === pick.hash);
        const rec = { slot: entry.slot, batch: entry.batch, from: pick.name, via: pick.via, action: same ? "already-in-inbox" : existing.length ? "replaced-in-inbox" : "new" };
        if (!dry && !same) {
          fs.mkdirSync(dir, { recursive: true });
          for (const n of existing) { fs.mkdirSync(path.join(dir, "_replaced"), { recursive: true }); fs.renameSync(path.join(dir, n), path.join(dir, "_replaced", `${at}-${n}`)); } // old files are kept, never deleted
          fs.copyFileSync(pick.abs, dest);
        }
        out.imported.push(rec); touched.add(entry.batch);
      }
      if (hint && !forced) touched.add(hint);
    }
    // gate: ordered mappings must be confirmed by a person (contact sheet) before they can reach final/
    const reportsDir = path.join(root, "import-reports"); if (!dry) fs.mkdirSync(reportsDir, { recursive: true });
    if (accept && !F.has("confirm-order")) for (const b of touched) { const p = path.join(reportsDir, `${b}.latest.json`); const pending = out.mappedByOrder.length || (!source && fs.existsSync(p) && JSON.parse(fs.readFileSync(p, "utf8")).mappedByOrder?.length); if (pending) { out.gate = `batch ${b} was matched BY ORDER: check the contact sheet, then repeat with --confirm-order`; out.exit = 3; return finish(out, root, batches, before, reportsDir, accept); } }
    if (dry) return finish(out, root, batches, before, reportsDir, accept);
    // 4. run the existing intake on every batch that received files
    const backup = path.join(state, `finals-backup-${at}`); if (accept) fs.cpSync(path.join(root, "final"), backup, { recursive: true });
    for (const b of touched) {
      fs.mkdirSync(path.join(root, "inbox", b), { recursive: true });
      const args = [path.join(HERE, "intake.mjs"), b, "--keep-existing"]; if (!accept) args.push("--dry"); if (replace.size) args.push("--replace", [...replace].join(",")); if (hold.length) args.push("--skip", hold.join(",")); if (o.val["allow-duplicate"]) args.push("--allow-duplicate", o.val["allow-duplicate"]);
      const r = spawnSync(process.execPath, args, { encoding: "utf8", env: { ...process.env, DS_ASSETS_ROOT: root } });
      if (r.status !== 0) throw new Error(`intake failed for ${b}: ${(r.stderr || r.stdout).trim().split("\n").slice(-3).join(" | ")}`);
      const rep = JSON.parse(fs.readFileSync(path.join(root, "inbox", b, "intake-report.json"), "utf8"));
      out.batches.push({ id: b, sheet: path.join(root, "preview", `batch-${b}.jpg`), expected: rep.expected, results: rep.results, unmatched: rep.unmatched });
    }
    // 5. integrity: every accepted image that existed before must still be byte-identical
    const after = snapFinals(root); const allowedChange = new Set([...replace].map((s) => `${s}.webp`)); out.violations = [];
    for (const [k, h] of before) if (after.get(k) !== h && !allowedChange.has(k)) out.violations.push(k);
    for (const k of after.keys()) if (!before.has(k) && !accept) out.violations.push(k);
    if (out.violations.length) { for (const k of out.violations) { const bk = path.join(backup, k); if (before.has(k) && fs.existsSync(bk)) fs.copyFileSync(bk, path.join(root, "final", k)); else if (!before.has(k)) fs.rmSync(path.join(root, "final", k), { force: true }); } out.exit = 2; }
    else if (accept) fs.rmSync(backup, { recursive: true, force: true });
    out.finalsUnchanged = out.violations.length === 0; out.finalsCount = after.size;
    return finish(out, root, batches, before, reportsDir, accept);
  } finally { if (!F.has("keep-staging")) fs.rmSync(staging, { recursive: true, force: true }); try { fs.rmdirSync(state); } catch {} }
}

// classify, write retry file + reports
function finish(out, root, batches, before, reportsDir, accept) {
  out.exit ??= 0; out.summary = [];
  for (const b of out.batches) {
    const meta = batches.find((x) => x.id === b.id); const importedSlots = new Set(out.imported.filter((i) => i.batch === b.id && i.action !== "already-in-inbox").map((i) => i.slot));
    const rows = b.results.map((r) => {
      let status, why = "";
      if (before.has(`${r.slot}.webp`) && !importedSlots.has(r.slot)) status = "accepted-earlier";
      else if (r.skipped) { status = "held"; why = out.holdNote || "held after visual review"; }
      else if (!r.file) status = "pending";
      else if (!r.ok) { status = "retry"; why = r.flags.join(" | "); }
      else { status = accept ? (r.written ? "accepted" : "kept") : "ready"; if (r.flags.length) { status = accept ? status : "review"; why = r.flags.join(" | "); } }
      return { n: r.n, slot: r.slot, name: r.name, status, why, kb: r.kb };
    });
    b.rows = rows;
    const retry = rows.filter((r) => r.status === "retry" || r.status === "held"); const texts = promptTexts(b.id, root);
    if (retry.length) {
      fs.mkdirSync(path.join(root, "retry"), { recursive: true });
      const md = [`# Retry list for ${b.id}`, "", "Paste each prompt into ChatGPT again (one per message). Save the new image with the file name shown (same name replaces the failed one), then run import again.", ""];
      for (const r of retry) { const s = meta.slots.find((x) => x.slot === r.slot); md.push(`## ${r.name}`, `Save as: \`${s.file}\``, `Problem: ${r.why}`, "", "```", `${texts[s.file] ?? "(prompt not found)"}${[retryHint(b.results.find((x) => x.slot === r.slot).flags), r.status === "held" ? out.holdNote : ""].filter(Boolean).join(" ") ? " " + [retryHint(b.results.find((x) => x.slot === r.slot).flags), r.status === "held" ? out.holdNote : ""].filter(Boolean).join(" ") : ""}`, "```", ""); }
      b.retryFile = path.join(root, "retry", `${b.id}.md`); fs.writeFileSync(b.retryFile, md.join("\n"));
    } else fs.rmSync(path.join(root, "retry", `${b.id}.md`), { force: true });
    delete b.results;
  }
  if (out.dry) return out; // a dry run writes nothing at all
  const slim = JSON.parse(JSON.stringify(out));
  fs.writeFileSync(path.join(reportsDir, `${out.at}.json`), JSON.stringify(slim, null, 1));
  for (const b of out.batches) fs.writeFileSync(path.join(reportsDir, `${b.id}.latest.json`), JSON.stringify({ at: out.at, mappedByOrder: out.mappedByOrder.filter((m) => b.rows.some((r) => r.slot === m.slot)), accept }, null, 1));
  return out;
}

export function print(out) {
  const L = (s = "") => console.log(s); const sym = { ready: "OK  ", review: "LOOK", retry: "RETRY", pending: "....", held: "HELD", accepted: "DONE", kept: "KEPT", "accepted-earlier": "have" };
  L(`Source: ${out.source}${out.sourceKind ? ` (${out.sourceKind})` : ""}${out.batchHint ? `   batch: ${out.batchHint}` : ""}`);
  if (out.gate) L(`\nSTOPPED: ${out.gate}`);
  for (const i of out.imported) L(`  ${i.action === "already-in-inbox" ? "same " : i.action === "new" ? "new  " : "swap "} ${i.slot}  <- ${i.from}${i.via !== "exact" ? `  (matched by ${i.via})` : ""}`);
  if (out.skippedAccepted.length) L(`  SKIP ${out.skippedAccepted.length} already-accepted image${out.skippedAccepted.length > 1 ? "s" : ""} left untouched (${out.skippedAccepted.map((x) => x.split("/")[1]).join(", ")}); --replace <slot> replaces one on purpose`);
  for (const r of out.rejected) L(`  REJECT ${r.file}: ${r.reason}`);
  for (const c of out.conflicts) L(`  CONFLICT ${c.slot}: ${c.files.join(", ")}: ${c.fix}`);
  if (out.unmatched.length) L(`  UNMATCHED (name not recognised): ${out.unmatched.join(", ")}${out.mappedByOrder.length ? "" : "  -> rename them, or use --batch <id> --by-order"}`);
  for (const m of out.mappedByOrder) L(`  BY ORDER ${m.file} -> ${m.slot}   (verify on the contact sheet)`);
  for (const n of out.notes) L(`  note: ${n}`);
  for (const b of out.batches) {
    const c = (s) => b.rows.filter((r) => r.status === s).length; L(`\nBatch ${b.id}: ${b.rows.length} slots`);
    for (const r of b.rows) L(`  ${(sym[r.status] ?? r.status).padEnd(5)} ${String(r.n).padStart(2, "0")} ${r.name}${r.kb ? `  ${r.kb} KB` : ""}${r.why ? `  [${r.why}]` : ""}`);
    L(`  ready ${c("ready") + c("review")} (look ${c("review")}) | accepted ${c("accepted") + c("kept") + c("accepted-earlier")} | retry ${c("retry")} | pending ${c("pending")} | held ${c("held")}`);
    L(`  contact sheet: ${b.sheet}`); if (b.retryFile) L(`  retry prompts: ${b.retryFile}`);
  }
  if (out.finalsUnchanged !== undefined) L(`\nPreviously accepted images unchanged: ${out.finalsUnchanged ? "yes" : "NO, restored: " + out.violations.join(", ")} (${out.finalsCount} in final/)`);
  if (out.batches.length && !out.accept && !out.dry) L(`Nothing was written to final/. After visual review: import.mjs --batch <id> --accept [--hold slot,slot]`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const o = parseArgs(process.argv.slice(2));
  if (o.flags.has("help") || (!o.source && !o.flags.size && !Object.keys(o.val).length)) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 11).map((l) => l.replace(/^\/\/ ?/, "")).join("\n")); process.exit(0); }
  const once = async () => { const out = await runImport(o); if (o.flags.has("json")) console.log(JSON.stringify(out, null, 1)); else print(out); return out; };
  try {
    if (o.flags.has("watch")) {
      if (o.flags.has("accept")) throw new Error("--watch only stages and validates; approve with --accept after you have looked at the contact sheet");
      o.flags.add("drop"); const root = assetsRoot(); const dir = o.source ?? process.env.DS_DROP_DIR ?? path.join(root, "drop"); fs.mkdirSync(dir, { recursive: true }); o.source = null;
      const sig = () => fs.readdirSync(dir).filter((f) => !f.startsWith(".")).map((f) => { const s = fs.statSync(path.join(dir, f)); return `${f}:${s.size}:${s.mtimeMs}`; }).sort().join("|");
      let done = sig(), last = done; console.log(`Watching ${dir} (Ctrl+C to stop). Drop a ZIP or images there; results are staged, never accepted automatically.`);
      setInterval(async () => { const now = sig(); if (now !== last) { last = now; return; } if (now === done) return; done = now; try { await once(); } catch (e) { console.error(`import failed: ${e.message}`); } }, (+o.val.interval || 5) * 1000);
    } else { const out = await once(); process.exit(out.exit); }
  } catch (e) { console.error(`Error: ${e.message}`); process.exit(1); }
}
