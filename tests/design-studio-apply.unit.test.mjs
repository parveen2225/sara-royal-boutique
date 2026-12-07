import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const APPLY = "scripts/design-studio-images/apply.mjs";
const run = (args, env = {}) => spawnSync(process.execPath, [APPLY, ...args], { encoding: "utf8", timeout: 20000, env: { PATH: process.env.PATH, ...env } });

test("apply.mjs refuses to change a non-local site without the second production confirmation (and never reaches the network)", () => {
  const r = run(["--base", "https://sararoyalboutique.com", "--mode", "static-path", "--apply"], { CONFIRM_DESIGN_STUDIO_UPLOAD: "yes", ADMIN_EMAIL: "a@b.c", ADMIN_PASSWORD: "x" });
  assert.equal(r.status, 1); assert.match(r.stderr, /not a local server.*CONFIRM_PRODUCTION_DESIGN_IMAGES=yes/s);
  // the same guard covers the Cloudinary mode and rollbacks
  assert.equal(run(["--base", "https://sararoyalboutique.com", "--mode", "cloudinary", "--apply"], { CONFIRM_DESIGN_STUDIO_UPLOAD: "yes" }).status, 1);
  assert.equal(run(["--base", "https://sararoyalboutique.com", "--rollback", "x.json", "--apply"], { CONFIRM_DESIGN_STUDIO_UPLOAD: "yes" }).status, 1);
  // and the original confirmation is still required
  assert.match(run(["--base", "http://localhost:3001", "--apply"]).stderr, /CONFIRM_DESIGN_STUDIO_UPLOAD=yes/);
});

test("apply.mjs: local-static stays local-only and unknown modes are rejected", () => {
  assert.match(run(["--base", "https://sararoyalboutique.com", "--mode", "local-static"]).stderr, /local server only/);
  assert.match(run(["--mode", "bogus"]).stderr, /Unknown --mode/);
});

test("static-path mode: verifies files are served byte-identical first, writes the backup BEFORE the first change, stops at the first failure, changes only the image", () => {
  const src = fs.readFileSync(APPLY, "utf8");
  const block = src.slice(src.indexOf('if (mode === "static-path") {\n  await login()'), src.indexOf("// 2) upload + assign"));
  assert.ok(block.length > 300);
  assert.ok(block.indexOf("fs.writeFileSync(bf") < block.indexOf("await put("), "backup is written before any write");
  assert.match(block, /process\.exit\(2\)/, "stops at the first failure");
  assert.doesNotMatch(block, /call\("(POST|DELETE)"/, "never creates or deletes anything");
  assert.match(src, /serves a DIFFERENT file/); assert.match(src, /is not served \(need HTTP 200 image\/\*\)/);
  assert.match(src, /fetchServed\(staticAddr\(s\)\)/);
  // a dry run against any site is read-only: public GETs only, no login
  const dry = src.slice(src.indexOf('if (!apply && mode === "static-path"'), src.indexOf('if (!apply) { console.log("Dry run'));
  assert.doesNotMatch(dry, /login\(|"PUT"|"POST"/);
});

test("apply.mjs login: validates credentials before any request, never echoes them, and --check-login is read-only", () => {
  const noCreds = run(["--check-login", "--base", "https://sararoyalboutique.com"]);
  assert.equal(noCreds.status, 1); assert.match(noCreds.stderr, /ADMIN_EMAIL and ADMIN_PASSWORD empty or not set.*Nothing was sent/s);
  const badMail = run(["--check-login", "--base", "https://sararoyalboutique.com"], { ADMIN_EMAIL: "not an email", ADMIN_PASSWORD: "S3cret-Value-XYZ" });
  assert.equal(badMail.status, 1); assert.match(badMail.stderr, /not a valid email.*Nothing was sent/s);
  assert.doesNotMatch(badMail.stdout + badMail.stderr, /S3cret-Value-XYZ|not an email/, "credentials are never printed");
  const src = fs.readFileSync(APPLY, "utf8");
  const check = src.slice(src.indexOf('if (has("--check-login"))'), src.indexOf("const current = async"));
  assert.match(check, /call\("GET", "auth\/me"\)/); assert.doesNotMatch(check, /"(PUT|POST|DELETE)"/, "check mode never writes");
  assert.doesNotMatch(src, /console\.(log|error)\([^)]*(cookie|process\.env\.ADMIN_PASSWORD)/, "cookie and password are never logged");
});

// Owner-session authentication (opt-in). Uses a throw-away fake server and fake tokens only: no real cookie, no production request.
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const fakeToken = (claims = {}) => `${b64({ alg: "HS256" })}.${b64(claims)}.c2ln`;
const withDir = (fn) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "apply-sess-")); try { return fn(d); } finally { fs.rmSync(d, { recursive: true, force: true }); } };
const runAsync = (args) => new Promise((resolve) => { const c = spawn(process.execPath, [APPLY, ...args], { env: { PATH: process.env.PATH } }); let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); c.on("close", (code) => resolve({ code, out })); });

test("session cookie file: must be a private regular file holding a well-formed, unexpired token; nothing is echoed", () => withDir((d) => {
  const tok = fakeToken({ exp: Math.floor(Date.now() / 1000) + 3600 }); const f = path.join(d, "c.txt"); const base = ["--check-login", "--base", "http://localhost:1", "--session-cookie-file"];
  fs.writeFileSync(f, tok, { mode: 0o644 }); fs.chmodSync(f, 0o644);
  let r = run([...base, f]); assert.equal(r.status, 1); assert.match(r.stderr, /readable by other users.*chmod 600/s);
  fs.chmodSync(f, 0o600); fs.writeFileSync(path.join(d, "bad.txt"), "hello", { mode: 0o600 });
  r = run([...base, path.join(d, "bad.txt")]); assert.match(r.stderr, /not a session token/);
  fs.writeFileSync(path.join(d, "old.txt"), fakeToken({ exp: 1 }), { mode: 0o600 });
  r = run([...base, path.join(d, "old.txt")]); assert.match(r.stderr, /session has expired/);
  fs.symlinkSync(f, path.join(d, "ln.txt")); r = run([...base, path.join(d, "ln.txt")]); assert.match(r.stderr, /regular file/);
  assert.match(run([...base, path.join(d, "missing.txt")]).stderr, /not found/);
  assert.match(run(["--check-login", "--base", "http://localhost:1", "--session-cookie-file", f, "--session-cookie-prompt"]).stderr, /either .* not both/);
  assert.match(run(["--check-login", "--base", "http://example.com", "--session-cookie-file", f]).stderr, /only sent to https/);
  assert.match(run(["--check-login", "--base", "http://localhost:1", "--session-cookie-prompt"]).stderr, /needs an interactive terminal/);
  for (const x of [r.stdout + r.stderr]) assert.doesNotMatch(x, new RegExp(tok.split(".")[2] + "$"));
}));

test("session cookie: validated via GET /api/auth/me, only an Owner is accepted, the cookie is sent as admin_session and never printed", async () => {
  let seen = "";
  const srv = http.createServer((req, res) => { seen = req.headers.cookie || ""; res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/auth/me") { res.end(JSON.stringify({ data: { role: srv.role } })); } else { res.statusCode = 404; res.end("{}"); } });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${srv.address().port}`;
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "apply-sess-")); const f = path.join(d, "c.txt"); const secret = "SECRETpart" + Date.now();
  const tok = `${b64({ alg: "HS256" })}.${b64({ exp: Math.floor(Date.now() / 1000) + 3600 })}.${secret}`; fs.writeFileSync(f, tok, { mode: 0o600 });
  try {
    srv.role = "staff"; let r = await runAsync(["--check-login", "--base", base, "--session-cookie-file", f]);
    assert.equal(r.code, 1); assert.match(r.out, /not an Owner session/); assert.equal(seen, `admin_session=${tok}`, "sent as the admin_session cookie");
    srv.role = "owner"; r = await runAsync(["--check-login", "--base", base, "--session-cookie-file", f]);
    assert.equal(r.code, 0); assert.match(r.out, /authentication OK.*role=owner/);
    assert.ok(!r.out.includes(secret) && !r.out.includes(tok), "the cookie is never printed");
  } finally { srv.close(); fs.rmSync(d, { recursive: true, force: true }); }
});

test("session auth source: no cookie via argument/env, never logged or written, email/password flow preserved", () => {
  const src = fs.readFileSync(APPLY, "utf8");
  assert.doesNotMatch(src, /process\.env\.ADMIN_SESSION|arg\("--session-cookie"/, "the cookie value is not taken from the environment or an argument");
  assert.doesNotMatch(src, /console\.(log|error)\([^)]*\b(token|cookie|raw)\b/, "no logging of the token/cookie");
  assert.doesNotMatch(src.slice(src.indexOf("const sessionLogin"), src.indexOf("let loggedIn")), /writeFileSync|"PUT"|"POST"|"DELETE"/, "session login only reads and validates");
  assert.match(src, /passwordLogin/); assert.match(src, /call\("POST", "auth\/login"/);
  assert.match(src, /u\?\.role !== "owner"/);
});
