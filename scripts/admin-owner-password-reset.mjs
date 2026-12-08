#!/usr/bin/env node
// One-time, owner-run recovery of an EXISTING Owner admin password. Uses the app's own hashing (bcryptjs, cost 12) and the app's `admins` collection.
//
//   Dry run (default, read-only):   MONGODB_URI=… node scripts/admin-owner-password-reset.mjs --email you@example.com
//   Reset:   CONFIRM_ADMIN_PASSWORD_RESET=yes [CONFIRM_PRODUCTION_ADMIN_RESET=yes] node scripts/admin-owner-password-reset.mjs --email you@example.com --apply [--verify-login https://sararoyalboutique.com]
//   Restore: same confirmations + --restore <backup file>     (puts the previous password hash and session cut-off back)
//
// Safety: the new password is typed twice on a hidden prompt (never an argument, env var or file); the MongoDB URI comes from MONGODB_URI or a hidden prompt
// (--uri-prompt) and is never printed. Exactly ONE active owner account must match --email. A protected backup (mode 0600, in a 0700 folder under your home
// directory, OUTSIDE the repo) is written and re-read BEFORE the write. The write changes only `password` and `sessionsValidAfter` of that one record
// (all earlier sessions are signed out); no other record, collection or field is touched. Afterwards the stored hash is checked against the typed
// password, and optionally the real login endpoint is called once. Passwords, hashes, tokens and cookies are never printed or logged.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { createRequire } from "node:module";
const require = createRequire(new URL("../package.json", import.meta.url)); const bcrypt = require("bcryptjs"); const mongoose = require("mongoose");
const arg = (n, d = "") => { const i = process.argv.indexOf(n); return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : d; };
const has = (n) => process.argv.includes(n);
const fail = (m, code = 1) => { console.error(`[ADMIN RESET] ${m}`); process.exit(code); };

const email = arg("--email").trim().toLowerCase(); const apply = has("--apply"); const restoreFile = arg("--restore"); const verifyBase = arg("--verify-login").replace(/\/$/, "");
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("pass the existing Owner's email with --email <address>.");
if (apply && restoreFile) fail("use either --apply or --restore, not both.");
const writing = apply || !!restoreFile;
if (writing && process.env.CONFIRM_ADMIN_PASSWORD_RESET !== "yes") fail("refusing to write: set CONFIRM_ADMIN_PASSWORD_RESET=yes together with --apply / --restore.");

const readHidden = (q) => new Promise((resolve, reject) => {
  const si = process.stdin; if (!si.isTTY) return reject(new Error("a hidden prompt needs an interactive terminal (stdin is not a TTY)"));
  process.stderr.write(q); si.setRawMode(true); si.resume(); si.setEncoding("utf8"); let buf = "";
  const done = () => { si.setRawMode(false); si.pause(); si.off("data", on); process.stderr.write("\n"); };
  const on = (chunk) => { for (const c of chunk) { if (c === "\r" || c === "\n" || c === "\u0004") { done(); return resolve(buf); } if (c === "\u0003") { done(); process.exit(130); } if (c === "\u007f" || c === "\b") buf = buf.slice(0, -1); else buf += c; } };
  si.on("data", on);
});

let uri = (process.env.MONGODB_URI ?? "").trim().replace(/^["']|["']$/g, "");
if (!uri && has("--uri-prompt")) uri = (await readHidden("MongoDB connection string (hidden, then Enter): ")).trim().replace(/^["']|["']$/g, "");
if (!/^mongodb(\+srv)?:\/\//i.test(uri)) fail("MONGODB_URI is not set (or not a mongodb:// URI). Export it in this shell, or add --uri-prompt for a hidden prompt.");
const loopback = /^mongodb:\/\/(?:[^@/]*@)?(?:127\.0\.0\.1|localhost)(?::\d+)?(?:[/?]|$)/i.test(uri);
const hostOf = (u) => /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)(?:\/([^?]*))?/i.exec(u) ?? []; const [, host, dbn] = hostOf(uri);
const target = loopback ? `local ${host}/${dbn || "(default db)"}` : `remote ${String(host).replace(/^[^.]+\./, "*.")}/${dbn || "(default db)"}`; // never the credentials
if (writing && !loopback && process.env.CONFIRM_PRODUCTION_ADMIN_RESET !== "yes") fail(`refusing to write to ${target}: it is not a local database. Also set CONFIRM_PRODUCTION_ADMIN_RESET=yes once the dry run has been reviewed.`);

const caFile = process.env.MONGODB_TLS_CA_FILE?.trim();
await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, connectTimeoutMS: 15000, family: 4, tls: !loopback, ...(!loopback && caFile ? { tlsCAFile: caFile } : {}) }).catch((e) => fail(`could not connect to ${target}: ${e.codeName || e.name || "error"} (details withheld: they can contain the connection string).`));
const admins = mongoose.connection.db.collection("admins");
const finish = async (code = 0) => { await mongoose.disconnect().catch(() => {}); process.exit(code); };
const bail = async (m) => { console.error(`[ADMIN RESET] ${m}`); await finish(1); };

const total = await admins.countDocuments({});
const matches = await admins.find({ email }).project({ email: 1, name: 1, role: 1, active: 1, sessionsValidAfter: 1, lastLoginAt: 1, updatedAt: 1 }).toArray();
console.log(`[ADMIN RESET] ${writing ? (apply ? "APPLY" : "RESTORE") : "DRY RUN"} | ${target} | admin accounts in collection: ${total}`);
if (matches.length !== 1) await bail(`expected exactly 1 account for that email, found ${matches.length}. Nothing changed.`);
const acct = matches[0];
if (!["owner", "admin"].includes(acct.role)) await bail(`that account's role is "${acct.role}", not Owner. Nothing changed.`);
if (acct.active === false) await bail("that account is disabled. Nothing changed.");
console.log(`Target: id ${acct._id}, name "${acct.name}", role ${acct.role}${acct.role === "admin" ? " (legacy value, treated as Owner)" : ""}, active, last login ${acct.lastLoginAt ? new Date(acct.lastLoginAt).toISOString() : "never"}.`);
const owners = await admins.countDocuments({ role: { $in: ["owner", "admin"] } }); console.log(`Owner accounts: ${owners}. Only the one above would be changed.`);

if (!writing) { console.log("Dry run: nothing was changed. To reset, add --apply (needs CONFIRM_ADMIN_PASSWORD_RESET=yes" + (loopback ? "" : " and CONFIRM_PRODUCTION_ADMIN_RESET=yes") + ")."); await finish(0); }

if (restoreFile) { // put the previous hash + session cut-off back from a backup this script wrote
  const st = fs.lstatSync(restoreFile, { throwIfNoEntry: false });
  if (!st || !st.isFile() || (st.mode & 0o077) !== 0) await bail("backup file missing, not a regular file, or readable by others (chmod 600).");
  const b = JSON.parse(fs.readFileSync(restoreFile, "utf8"));
  if (String(b.id) !== String(acct._id) || b.email !== email || typeof b.passwordHash !== "string") await bail("this backup does not belong to the target account.");
  const $set = { password: b.passwordHash }; const op = b.sessionsValidAfter ? { $set: { ...$set, sessionsValidAfter: new Date(b.sessionsValidAfter) } } : { $set, $unset: { sessionsValidAfter: "" } };
  const r = await admins.updateOne({ _id: acct._id, email }, op); console.log(`Restore: matched ${r.matchedCount}, modified ${r.modifiedCount}. Previous password hash and session cut-off are back (nothing printed).`);
  await finish(r.matchedCount === 1 ? 0 : 1);
}

// APPLY: hidden password twice -> protected backup (verified) -> single targeted update -> verify.
let pw1 = "", pw2 = ""; try { pw1 = await readHidden("New password (hidden, at least 12 characters): "); pw2 = await readHidden("Repeat new password (hidden): "); } catch (e) { await bail(`${e.message}. Nothing changed.`); }
if (pw1 !== pw2) await bail("the two entries differ. Nothing changed.");
if (pw1.length < 12 || pw1.length > 200) await bail("the password must be 12 to 200 characters. Nothing changed.");
const full = await admins.findOne({ _id: acct._id }, { projection: { password: 1, sessionsValidAfter: 1, email: 1 } });
if (await bcrypt.compare(pw1, full.password).catch(() => false)) await bail("the new password equals the current one. Nothing changed.");
const dir = path.join(os.homedir(), "sara-admin-reset-backups"); fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.chmodSync(dir, 0o700);
const bf = path.join(dir, `admin-${String(acct._id)}-${Date.now()}.json`);
fs.writeFileSync(bf, JSON.stringify({ id: String(acct._id), email, passwordHash: full.password, sessionsValidAfter: full.sessionsValidAfter ?? null, takenAt: new Date().toISOString(), note: "contains the OLD password hash: keep private, delete when no longer needed" }), { mode: 0o600, flag: "wx" });
const back = JSON.parse(fs.readFileSync(bf, "utf8")); if (back.passwordHash !== full.password || (fs.statSync(bf).mode & 0o077) !== 0) await bail("the backup could not be verified. Nothing changed.");
console.log(`Backup written and verified (mode 600): ${bf}`);
const hash = await bcrypt.hash(pw1, 12);
const r = await admins.updateOne({ _id: acct._id, email }, { $set: { password: hash, sessionsValidAfter: new Date() } });
if (r.matchedCount !== 1 || r.modifiedCount !== 1) await bail(`unexpected result (matched ${r.matchedCount}, modified ${r.modifiedCount}). Check the account; the backup is at ${bf}.`);
const after = await admins.findOne({ _id: acct._id }, { projection: { password: 1 } }); const totalAfter = await admins.countDocuments({});
const okHash = await bcrypt.compare(pw1, after.password);
console.log(`Updated 1 record (password + sessionsValidAfter only). Stored hash matches the new password: ${okHash}. Admin accounts before/after: ${total}/${totalAfter}. Previous sessions are signed out.`);
if (verifyBase) {
  if (!/^https:\/\//.test(verifyBase) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(verifyBase)) await bail("--verify-login needs an https:// site (or localhost).");
  const lr = await fetch(`${verifyBase}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: pw1 }) }).catch(() => null);
  console.log(lr ? `Login check against ${verifyBase}/api/auth/login: HTTP ${lr.status} ${lr.ok ? "(new password accepted)" : "(NOT accepted)"}` : "Login check: the site could not be reached.");
}
console.log(`Rollback if needed: CONFIRM_ADMIN_PASSWORD_RESET=yes${loopback ? "" : " CONFIRM_PRODUCTION_ADMIN_RESET=yes"} node scripts/admin-owner-password-reset.mjs --email ${email} --restore ${bf}`);
await finish(okHash ? 0 : 1);
