import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { assertDatabaseAllowed, describeMongoTarget, isLoopbackUri } from "../src/lib/mongodb.ts";

const ATLAS = "mongodb+srv://user:secret@cluster0.abcde.mongodb.net/boutique?retryWrites=true";
const LOCAL = "mongodb://127.0.0.1:27018/sara_dev";

test("dev backend guard: DEV_DB_LOCAL_ONLY=1 refuses any remote database and never prints credentials", () => {
  const prev = process.env.DEV_DB_LOCAL_ONLY;
  try {
    process.env.DEV_DB_LOCAL_ONLY = "1";
    assert.doesNotThrow(() => assertDatabaseAllowed(LOCAL));
    assert.doesNotThrow(() => assertDatabaseAllowed("mongodb://localhost:27017/x"));
    assert.throws(() => assertDatabaseAllowed(ATLAS), (e) => /Refusing to connect/.test(e.message) && !e.message.includes("secret") && !e.message.includes("user:"));
    assert.throws(() => assertDatabaseAllowed("mongodb://10.0.0.5:27017/boutique"), /Refusing/);
    delete process.env.DEV_DB_LOCAL_ONLY; // the normal website (npm run dev / production) is not restricted
    assert.doesNotThrow(() => assertDatabaseAllowed(ATLAS));
  } finally {
    if (prev === undefined) delete process.env.DEV_DB_LOCAL_ONLY; else process.env.DEV_DB_LOCAL_ONLY = prev;
  }
});

test("describeMongoTarget: local vs remote, no credentials", () => {
  assert.equal(describeMongoTarget(LOCAL), "local 127.0.0.1:27018/sara_dev");
  assert.equal(describeMongoTarget(ATLAS), "remote *.abcde.mongodb.net");
  assert.equal(isLoopbackUri("mongodb://127.0.0.1.evil.com/x"), false);
});

test("npm run dev:local starts the isolated backend: local MongoDB, guard on, Cloudinary and Try-On off", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.scripts["dev:local"], "node scripts/dev-backend.mjs");
  assert.equal(pkg.scripts.dev, "next dev --webpack", "the normal dev script is unchanged");
  const s = fs.readFileSync("scripts/dev-backend.mjs", "utf8");
  for (const re of [/MONGODB_URI: uri/, /DEV_DB_LOCAL_ONLY: "1"/, /CLOUDINARY_URL: ""/, /TRYON_PROVIDER: "off"/, /--bind_ip", "127\.0\.0\.1"/, /NEXT_DIST_DIR: "\.next-devlocal"/]) assert.match(s, re);
  assert.match(fs.readFileSync(".gitignore", "utf8"), /^\/\.dev-data\/$/m);
});
