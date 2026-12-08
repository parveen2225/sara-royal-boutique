import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const SCRIPT = "scripts/admin-owner-password-reset.mjs";
const run = (args, env = {}) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", timeout: 20000, env: { PATH: process.env.PATH, ...env } });

test("owner password reset: refuses to write without confirmations and never reaches a database", () => {
  assert.match(run(["--email", "a@b.co", "--apply"]).stderr, /CONFIRM_ADMIN_PASSWORD_RESET=yes/);
  assert.match(run(["--email", "a@b.co", "--restore", "x.json"]).stderr, /CONFIRM_ADMIN_PASSWORD_RESET=yes/);
  assert.match(run(["--email", "a@b.co", "--apply", "--restore", "x.json"], { CONFIRM_ADMIN_PASSWORD_RESET: "yes" }).stderr, /not both/);
  const remote = run(["--email", "a@b.co", "--apply"], { CONFIRM_ADMIN_PASSWORD_RESET: "yes", MONGODB_URI: "mongodb+srv://user:SECRETPW@cluster0.example.mongodb.net/db" });
  assert.match(remote.stderr, /not a local database.*CONFIRM_PRODUCTION_ADMIN_RESET=yes/s);
  assert.doesNotMatch(remote.stdout + remote.stderr, /SECRETPW|user:/, "the connection string is never echoed");
});

test("owner password reset: needs a valid --email and a MongoDB URI", () => {
  assert.match(run([]).stderr, /--email/);
  assert.match(run(["--email", "not-an-email"]).stderr, /--email/);
  assert.match(run(["--email", "a@b.co"]).stderr, /MONGODB_URI is not set/);
});

test("owner password reset source: bcryptjs cost 12, one targeted update, protected backup first, no secrets printed", () => {
  const src = fs.readFileSync(SCRIPT, "utf8");
  assert.match(src, /bcrypt\.hash\(pw1, 12\)/);
  assert.match(src, /updateOne\(\{ _id: acct\._id, email \}, \{ \$set: \{ password: hash, sessionsValidAfter: new Date\(\) \} \}\)/, "only password + sessionsValidAfter of one record");
  assert.doesNotMatch(src, /deleteMany|deleteOne|insertOne|insertMany|updateMany|dropCollection|\.drop\(/, "no other write operations");
  assert.ok(src.indexOf('flag: "wx"') < src.indexOf("admins.updateOne({ _id: acct._id, email }, { $set: { password: hash"), "backup is written before the update");
  assert.match(src, /mode: 0o600/);
  assert.match(src, /exactly 1 account/);
  assert.doesNotMatch(src, /\$\{[^}]*\b(pw1|pw2|hash|uri|passwordHash|full\.password|after\.password)\b[^}]*\}/, "plaintext password, hash and URI are never interpolated into output");
  assert.doesNotMatch(src, /process\.env\.(NEW_)?(ADMIN_)?PASSWORD/, "the new password is never read from the environment");
});
