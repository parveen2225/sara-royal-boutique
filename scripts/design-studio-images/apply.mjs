#!/usr/bin/env node
// Applies prepared Design Studio images to EXISTING categories and styles through the existing authenticated Admin API.
// Dry run by default (no login, no network writes). Never creates or deletes a category/style, never touches designs, products or orders.
//
//   node scripts/design-studio-images/apply.mjs --images ../design-studio-assets/final                 # dry run: validates files, prints the plan
//   ADMIN_EMAIL=… ADMIN_PASSWORD=… CONFIRM_DESIGN_STUDIO_UPLOAD=yes node scripts/design-studio-images/apply.mjs --images <dir> --base https://sararoyalboutique.com --apply
//   … --rollback <backup-file>                                       # puts the previous image addresses back (records only; uploads stay in Cloudinary)
//   dev only: --base http://localhost:3001 --mode local-static        # copies files into public/images/design-studio/ instead of Cloudinary
//   --mode static-path   # NO upload: points the records at the copies already deployed in the site's own public/images/design-studio/ (any base).
//                        # Every file must be served by --base, byte-identical to final/, before anything is written; the rollback backup is
//                        # written BEFORE the first change; stops at the first failure. A non-local --base also needs CONFIRM_PRODUCTION_DESIGN_IMAGES=yes.
//
// File layout: <images>/<category-slug>/_cover.webp and <images>/<category-slug>/<style-slug>.webp (names from manifest.json).
// Safety: files are checked first (4:5, 800-2000 px wide, <= 400 KB, no two slots share a picture); a ledger (sha256 -> address) makes a re-run
// upload nothing twice; before changing anything the previous address of every slot is written to backup-<time>.json.
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import { createRequire } from "node:module";
const require = createRequire(new URL("../../package.json", import.meta.url)); const sharp = require("sharp");
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : d; };
const has = (n) => process.argv.includes(n);
const root = new URL("../../../design-studio-assets/", import.meta.url).pathname; const man = JSON.parse(fs.readFileSync(root + "manifest.json", "utf8"));
const dir = path.resolve(arg("--images", root + "final")); const base = arg("--base", "http://localhost:3001").replace(/\/$/, ""); const mode = arg("--mode", "cloudinary");
const apply = has("--apply"); const rollback = arg("--rollback", "");
const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base);
if (mode === "local-static" && !isLocal) { console.error("local-static is for a local server only."); process.exit(1); }
if (!["cloudinary", "local-static", "static-path"].includes(mode)) { console.error(`Unknown --mode "${mode}" (cloudinary | local-static | static-path).`); process.exit(1); }
if (apply && !isLocal && process.env.CONFIRM_PRODUCTION_DESIGN_IMAGES !== "yes") { console.error(`Refusing to change ${base}: it is not a local server. Also set CONFIRM_PRODUCTION_DESIGN_IMAGES=yes once the dry run has been reviewed and approved.`); process.exit(1); }
if (apply && process.env.CONFIRM_DESIGN_STUDIO_UPLOAD !== "yes") { console.error("Refusing to apply: set CONFIRM_DESIGN_STUDIO_UPLOAD=yes together with --apply."); process.exit(1); }
let cookie = "";
const call = async (method, p, body, extra = {}) => { const r = await fetch(`${base}/api/${p}`, { method, headers: { ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined, ...extra }); const j = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, j, r }; };
const login = async () => { const r = await call("POST", "auth/login", { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }); if (!r.ok) throw new Error(`admin login failed (${r.status})`); cookie = (r.r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; "); };
const current = async () => { const [c, s] = await Promise.all([call("GET", "design-studio/categories?all=true"), call("GET", "design-studio/subcategories?all=true")]); return { cats: new Map(c.j.data.map((x) => [x.id, x])), subs: new Map(s.j.data.map((x) => [x.id, x])) }; };
const put = async (slot, cur, image) => slot.kind === "category"
  ? call("PUT", "design-studio/categories", { id: cur.id, name: cur.name, slug: cur.slug, description: cur.description, image, displayOrder: cur.displayOrder, isActive: cur.isActive })
  : call("PUT", "design-studio/subcategories", { id: cur.id, categoryId: cur.categoryId, name: cur.name, slug: cur.slug, description: cur.description, image, displayOrder: cur.displayOrder, isActive: cur.isActive });

if (rollback) { // restore previous addresses
  const bk = JSON.parse(fs.readFileSync(rollback, "utf8")); if (!apply) { console.log(`Dry run: would restore ${bk.slots.length} previous image addresses on ${base}.`); process.exit(0); }
  await login(); const now = await current(); let n = 0;
  for (const b of bk.slots) { const cur = (b.kind === "category" ? now.cats : now.subs).get(b.id); if (!cur) continue; const r = await put({ kind: b.kind }, cur, b.previous); if (r.ok) n++; else console.error("failed", b.slot, r.status); }
  console.log(`Restored ${n} of ${bk.slots.length}.`); process.exit(0);
}

const staticName = (s) => `${s.slot.replace("/", "--")}.webp`;
const staticAddr = (s) => `/images/design-studio/${staticName(s)}`;
// sha256 of what the site really serves at an address (null unless HTTP 200 and an image content type)
const fetchServed = async (addr) => { try { const r = await fetch(`${base}${addr}`, { headers: { "user-agent": "design-studio-apply-check" } }); if (!r.ok || !(r.headers.get("content-type") || "").startsWith("image/")) return null; return crypto.createHash("sha256").update(Buffer.from(await r.arrayBuffer())).digest("hex"); } catch { return null; } };

// 1) check files
const plan = []; const problems = []; const seen = new Map();
for (const s of man.slots) {
  const f = path.join(dir, s.file); if (!fs.existsSync(f)) { plan.push({ s, state: "missing" }); continue; }
  const buf = fs.readFileSync(f); const m = await sharp(buf).metadata(); const ratio = m.width / m.height; const sha = crypto.createHash("sha256").update(buf).digest("hex");
  const issues = []; if (Math.abs(ratio - 0.8) > 0.02) issues.push(`aspect ${ratio.toFixed(2)} (need 0.80)`); if (m.width < 800 || m.width > 2000) issues.push(`width ${m.width}px (800-2000)`); if (buf.length > 400 * 1024) issues.push(`${Math.round(buf.length / 1024)} KB (max 400)`);
  if (seen.has(sha)) issues.push(`same picture as ${seen.get(sha)}`); else seen.set(sha, s.slot);
  if (mode === "static-path") { // the copy in the website repo must equal final/, and the target site must really serve it
    const repoCopy = new URL(`../../public/images/design-studio/${staticName(s)}`, import.meta.url).pathname;
    if (!fs.existsSync(repoCopy) || crypto.createHash("sha256").update(fs.readFileSync(repoCopy)).digest("hex") !== sha) issues.push("public/images/design-studio copy is missing or differs from final/");
    else { const served = await fetchServed(staticAddr(s)); if (served !== sha) issues.push(served ? `${base}${staticAddr(s)} serves a DIFFERENT file` : `${base}${staticAddr(s)} is not served (need HTTP 200 image/*)`); }
  }
  plan.push({ s, f, buf, sha, bytes: buf.length, state: issues.length ? "invalid" : "ready", issues }); if (issues.length) problems.push(`${s.slot}: ${issues.join(", ")}`);
}
const count = (st) => plan.filter((p) => p.state === st).length; const kb = plan.filter((p) => p.bytes).reduce((a, p) => a + p.bytes, 0) / 1024;
console.log(`${apply ? "[APPLY]" : "[DRY RUN]"} ${base} (${mode}) | slots ${plan.length}: ready ${count("ready")}, invalid ${count("invalid")}, missing ${count("missing")} | ${(kb / 1024).toFixed(1)} MB`);
problems.slice(0, 20).forEach((p) => console.log("  invalid:", p));
if (!apply && mode === "static-path" && count("ready")) { // read-only preview of what an apply would change (public lists, no login)
  try {
    const [c, sub] = await Promise.all([call("GET", "design-studio/categories"), call("GET", "design-studio/subcategories")]);
    const now = { category: new Map(c.j.data.map((x) => [x.id, x.image])), style: new Map(sub.j.data.map((x) => [x.id, x.image])) };
    const rows = plan.filter((p) => p.state === "ready").map((p) => ({ p, before: (p.s.kind === "category" ? now.category : now.style).get(p.s.kind === "category" ? p.s.categoryId : p.s.subcategoryId) }));
    const change = rows.filter((r) => r.before !== staticAddr(r.p.s));
    console.log(`Preview: ${change.length} record(s) would change (${change.filter((r) => r.p.s.kind === "category").length} category covers, ${change.filter((r) => r.p.s.kind !== "category").length} styles), ${rows.length - change.length} already set. Only the image address changes.`);
    change.slice(0, 3).forEach((r) => console.log(`  ${r.p.s.slot}: ${String(r.before).split("?")[0].slice(0, 70)} -> ${staticAddr(r.p.s)}`));
  } catch (e) { console.log("Preview unavailable:", e.message); }
}
if (!apply) { console.log("Dry run: nothing was uploaded or changed."); process.exit(count("invalid") ? 2 : 0); }
if (count("invalid")) { console.error("Fix the invalid files first."); process.exit(2); }

// 2a) static-path: no upload. Backup FIRST, then change only the image address of records that differ, stopping at the first failure.
if (mode === "static-path") {
  await login(); const now = await current(); const todo = [];
  for (const p of plan.filter((x) => x.state === "ready")) { const cur = (p.s.kind === "category" ? now.cats : now.subs).get(p.s.kind === "category" ? p.s.categoryId : p.s.subcategoryId); if (!cur) { console.error("no such record:", p.s.slot); process.exit(2); } if (cur.image !== staticAddr(p.s)) todo.push({ p, cur }); }
  const bf = path.join(dir, `backup-${Date.now()}.json`);
  fs.writeFileSync(bf, JSON.stringify({ at: new Date().toISOString(), base, mode, slots: todo.map((t) => ({ slot: t.p.s.slot, kind: t.p.s.kind, id: t.cur.id, previous: t.cur.image })) }, null, 1));
  console.log(`Backup of ${todo.length} previous image address(es) written BEFORE any change: ${bf}`);
  let done = 0; for (const t of todo) { const r = await put(t.p.s, t.cur, staticAddr(t.p.s)); if (!r.ok) { console.error(`update failed at ${t.p.s.slot} (${r.status} ${r.j?.message ?? ""}); stopped. Restore with --rollback ${bf} --apply`); process.exit(2); } done++; }
  console.log(`Assigned ${done} of ${todo.length} (${plan.filter((x) => x.state === "ready").length - todo.length} already set). Rollback: --rollback ${bf} --apply`); process.exit(0);
}

// 2) upload + assign
await login(); const now = await current(); const ledgerFile = path.join(dir, "ledger.json"); const ledger = fs.existsSync(ledgerFile) ? JSON.parse(fs.readFileSync(ledgerFile, "utf8")) : {};
const backup = { at: new Date().toISOString(), base, slots: [] }; let done = 0, skipped = 0, failed = 0;
for (const p of plan.filter((x) => x.state === "ready")) {
  const cur = (p.s.kind === "category" ? now.cats : now.subs).get(p.s.kind === "category" ? p.s.categoryId : p.s.subcategoryId); if (!cur) { console.error("no such record:", p.s.slot); failed++; continue; }
  let url = ledger[p.sha]?.url;
  if (!url) {
    if (mode === "local-static") { const name = `${p.s.slot.replace("/", "--")}.webp`; const target = new URL(`../../public/images/design-studio/${name}`, import.meta.url).pathname; fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, p.buf); url = `/images/design-studio/${name}`; }
    else { const fd = new FormData(); fd.append("files", new File([p.buf], `sara-royal-${p.s.slot.replace("/", "-")}.webp`, { type: "image/webp" })); const u = await call("POST", "upload", fd); if (!u.ok) { console.error("upload failed", p.s.slot, u.status, u.j?.message); failed++; continue; } url = u.j.data.url; }
    ledger[p.sha] = { url, slot: p.s.slot }; fs.writeFileSync(ledgerFile, JSON.stringify(ledger, null, 1));
  } else skipped++;
  if (cur.image === url) continue;
  backup.slots.push({ slot: p.s.slot, kind: p.s.kind, id: cur.id, previous: cur.image });
  const r = await put(p.s, cur, url); if (r.ok) done++; else { console.error("update failed", p.s.slot, r.status, r.j?.message); failed++; }
}
const bf = path.join(dir, `backup-${Date.now()}.json`); fs.writeFileSync(bf, JSON.stringify(backup, null, 1));
console.log(`Assigned ${done}, reused uploads ${skipped}, failed ${failed}. Previous addresses saved in ${bf}`);
