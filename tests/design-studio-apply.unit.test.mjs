import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";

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
