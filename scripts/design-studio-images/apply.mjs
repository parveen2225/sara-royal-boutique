#!/usr/bin/env node
// Applies prepared Design Studio images to EXISTING categories and styles through the existing authenticated Admin API.
// Dry run by default (no login, no network writes). `--check-login` = read-only credential test (login + GET /api/auth/me, prints only the role). Never creates or deletes a category/style, never touches designs, products or orders.
//
//   node scripts/design-studio-images/apply.mjs --images ../design-studio-assets/final                 # dry run: validates files, prints the plan
//   ADMIN_EMAIL=… ADMIN_PASSWORD=… CONFIRM_DESIGN_STUDIO_UPLOAD=yes node scripts/design-studio-images/apply.mjs --images <dir> --base https://sararoyalboutique.com --apply
//   Owner session instead of a password (opt-in): add  --session-cookie-file <file mode 600>  or  --session-cookie-prompt  (hidden input) and omit ADMIN_EMAIL/ADMIN_PASSWORD.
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
const passwordLogin = async () => { // POST /api/auth/login {email,password} -> httpOnly JWT cookie (admin_session); same flow as the Admin Panel. Never prints credentials or the cookie.
  const email = (process.env.ADMIN_EMAIL ?? "").trim(), password = process.env.ADMIN_PASSWORD ?? "";
  const missing = [!email && "ADMIN_EMAIL", !password && "ADMIN_PASSWORD"].filter(Boolean);
  if (missing.length) throw new Error(`admin login not attempted: ${missing.join(" and ")} empty or not set in this shell (the server answers 400 when either is missing). Nothing was sent.`);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("admin login not attempted: ADMIN_EMAIL is not a valid email address (check quotes and spaces). Nothing was sent.");
  if (password.length > 200) throw new Error("admin login not attempted: ADMIN_PASSWORD is longer than 200 characters (the server rejects that with 400). Nothing was sent.");
  const r = await call("POST", "auth/login", { email, password }); if (!r.ok) throw new Error(`admin login failed (${r.status}${r.j?.message ? `: ${r.j.message}` : ""})`);
  cookie = (r.r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; "); if (!cookie) throw new Error("admin login answered OK but returned no session cookie");
};
// Opt-in alternative to email/password: reuse an already-authenticated OWNER session (the `admin_session` cookie value). The value is read ONLY from a
// protected local file (--session-cookie-file, must be a regular file owned by you with mode 600) or hidden terminal input (--session-cookie-prompt);
// never from an argument, the environment or the chat, never printed, logged, stored or written to backups. It is then validated through the existing
// GET /api/auth/me (server-side verification + active account) and must be an Owner, so no authentication or authorization is bypassed.
const SESSION_COOKIE_NAME = "admin_session"; const sessionFile = arg("--session-cookie-file", ""); const sessionPrompt = has("--session-cookie-prompt");
const readHidden = (q) => new Promise((resolve, reject) => {
  const si = process.stdin; if (!si.isTTY) return reject(new Error("--session-cookie-prompt needs an interactive terminal (stdin is not a TTY)"));
  process.stderr.write(q); si.setRawMode(true); si.resume(); si.setEncoding("utf8"); let buf = "";
  const done = () => { si.setRawMode(false); si.pause(); si.off("data", on); process.stderr.write("\n"); };
  const on = (chunk) => { for (const c of chunk) { if (c === "\r" || c === "\n" || c === "\u0004") { done(); return resolve(buf); } if (c === "\u0003") { done(); process.exit(130); } if (c === "\u007f" || c === "\b") buf = buf.slice(0, -1); else buf += c; } };
  si.on("data", on);
});
const readSessionToken = async () => {
  if (sessionFile && sessionPrompt) throw new Error("use either --session-cookie-file or --session-cookie-prompt, not both");
  let raw;
  if (sessionFile) {
    const st = fs.lstatSync(sessionFile, { throwIfNoEntry: false });
    if (!st) throw new Error("session cookie file not found");
    if (!st.isFile()) throw new Error("session cookie file must be a regular file (not a symlink or directory)");
    if (typeof process.getuid === "function" && st.uid !== process.getuid()) throw new Error("session cookie file must be owned by you");
    if ((st.mode & 0o077) !== 0) throw new Error("session cookie file is readable by other users: run  chmod 600 <file>  and try again");
    if (st.size > 4096) throw new Error("session cookie file is too large");
    raw = fs.readFileSync(sessionFile, "utf8");
  } else raw = await readHidden("Session cookie value (hidden, then Enter): ");
  const token = raw.trim().replace(/^["']|["']$/g, "").replace(new RegExp(`^${SESSION_COOKIE_NAME}=`), "").trim();
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw new Error(`the value is not a session token (expected the ${SESSION_COOKIE_NAME} cookie value: three dot-separated parts)`);
  try { const exp = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")).exp; if (typeof exp === "number" && exp * 1000 < Date.now()) throw new Error("expired"); }
  catch (e) { if (e.message === "expired") throw new Error("the session has expired: sign in to the Admin Panel again and copy a fresh cookie"); }
  return token;
};
const sessionLogin = async () => {
  if (!isLocal && !base.startsWith("https://")) throw new Error("a session cookie is only sent to https:// sites (or localhost)");
  cookie = `${SESSION_COOKIE_NAME}=${await readSessionToken()}`;
  const me = await call("GET", "auth/me"); cookie = me.ok ? cookie : ""; // never keep an unverified cookie
  if (!me.ok) throw new Error(`the server did not accept this session (${me.status}): it may be expired, signed out, or from another site`);
  const u = me.j?.data ?? me.j; if (u?.role !== "owner") throw new Error("this session is not an Owner session; refusing to continue");
};
let loggedIn = false;
const login = async () => { if (loggedIn) return; if (sessionFile || sessionPrompt) await sessionLogin(); else await passwordLogin(); loggedIn = true; };
if (has("--check-login")) { // READ-ONLY credential test: logs in and calls GET /api/auth/me. Reads and writes nothing else; prints only the role.
  try { await login(); const me = await call("GET", "auth/me"); if (!me.ok) throw new Error(`session check failed (${me.status})`); const u = me.j?.data ?? me.j; console.log(`[CHECK LOGIN] ${base}: authentication OK, session valid, role=${u?.role ?? "unknown"}. Nothing was read or changed.`); process.exit(0); }
  catch (e) { console.error(`[CHECK LOGIN] ${base}: ${e.message}`); process.exit(1); }
}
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
