#!/usr/bin/env node
// Isolated development backend: a LOCAL MongoDB (data kept in .dev-data/, gitignored) plus `next dev` on its own port.
// This is the backend the mobile app uses in development (sara-royal-boutique-Native/.env.development.local), so app
// testing never reaches the live database.
//
//   npm run dev:local               -> http://localhost:3001, MongoDB 127.0.0.1:27018/sara_dev (seeded on first start)
//   npm run dev:local -- --reseed   -> drop the LOCAL sara_dev database and seed it again
//   DEV_PORT / DEV_DB_PORT          -> other ports
//   npm run dev:local -- --auth-emulator
//                                   -> customer logins use the local Firebase Auth Emulator (127.0.0.1:9099, project
//                                      demo-sara-royal) instead of the real Firebase project: no real accounts are created.
//                                      Start it first: firebase emulators:start --only auth --project demo-sara-royal
//
// Safety:
//   * MONGODB_URI is set here to the local server; it takes precedence over .env / .env.local (Next never overrides an
//     environment variable that is already set), and DEV_DB_LOCAL_ONLY=1 makes src/lib/mongodb.ts refuse any remote URI.
//   * Cloudinary is switched off (admin uploads would otherwise go to the real media library) and AI Try-On is off.
//   * Customer accounts use the same Firebase project as the website (Firebase has no separate dev project here), but the
//     customer profiles they create are stored in the local database.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";
import { MongoBinary } from "mongodb-memory-server-core";
import { seedDevDatabase } from "./dev-seed.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.DEV_PORT || 3001);
const DB_PORT = Number(process.env.DEV_DB_PORT || 27018);
const DB_NAME = "sara_dev";
const dataDir = path.join(root, ".dev-data", "mongo");
const uri = `mongodb://127.0.0.1:${DB_PORT}/${DB_NAME}`;
const reseed = process.argv.includes("--reseed");
const authEmulator = process.argv.includes("--auth-emulator");
const EMULATOR_HOST = process.env.DEV_AUTH_EMULATOR_HOST || "127.0.0.1:9099";

const portBusy = (port) => new Promise((resolve) => {
  const s = net.connect({ host: "127.0.0.1", port }, () => { s.destroy(); resolve(true); });
  s.on("error", () => resolve(false));
});

if (await portBusy(PORT)) { console.error(`[dev-backend] Port ${PORT} is already in use. Stop that server or set DEV_PORT.`); process.exit(1); }

// ---- local MongoDB
fs.mkdirSync(dataDir, { recursive: true });
let mongod = null;
if (await portBusy(DB_PORT)) {
  console.log(`[dev-backend] Reusing the MongoDB already listening on 127.0.0.1:${DB_PORT}.`);
} else {
  const bin = await MongoBinary.getPath();
  mongod = spawn(bin, ["--dbpath", dataDir, "--port", String(DB_PORT), "--bind_ip", "127.0.0.1", "--quiet"], { stdio: ["ignore", "ignore", "inherit"] });
  mongod.on("exit", (code) => { if (code) console.error(`[dev-backend] mongod exited with code ${code}`); });
  for (let i = 0; i < 60 && !(await portBusy(DB_PORT)); i++) await new Promise((r) => setTimeout(r, 250));
}

const client = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 10000 });
const db = client.db(DB_NAME);
const hello = await db.admin().command({ hello: 1 });
if (!/^(127\.0\.0\.1|localhost):/.test(hello.me ?? `127.0.0.1:${DB_PORT}`)) throw new Error("Not a local MongoDB; refusing to continue.");
if (reseed) { await db.dropDatabase(); console.log("[dev-backend] Dropped the local sara_dev database (--reseed)."); }
if ((await db.collection("unstitchedsuits").countDocuments()) === 0) {
  const r = await seedDevDatabase(db);
  console.log(`[dev-backend] Seeded the local database with ${r.suits} sample suits.`);
}
const suits = await db.collection("unstitchedsuits").countDocuments();
await client.close();

console.log("");
console.log(`[dev-backend] Website + API : http://localhost:${PORT}`);
console.log(`[dev-backend] Database      : LOCAL ${uri} (${suits} suits) — the live database is never used`);
console.log(`[dev-backend] Android emulator: adb reverse tcp:${PORT} tcp:${PORT}  (then the app's localhost:${PORT} reaches this server)`);
console.log(`[dev-backend] Customer login : ${authEmulator ? `LOCAL Firebase Auth Emulator ${EMULATOR_HOST} (project demo-sara-royal)` : "the real Firebase project from .env.local"}`);
console.log("");

// ---- next dev, with its own build folder so it can run next to `npm run dev` (:3000)
const env = {
  ...process.env,
  NODE_ENV: "development",
  MONGODB_URI: uri,
  DEV_DB_LOCAL_ONLY: "1",
  NEXT_DIST_DIR: ".next-devlocal",
  CLOUDINARY_URL: "", CLOUDINARY_CLOUD_NAME: "", CLOUDINARY_API_KEY: "", CLOUDINARY_API_SECRET: "",
  TRYON_PROVIDER: "off", GEMINI_API_KEY: "",
  NEXT_TELEMETRY_DISABLED: "1",
  // Local Auth Emulator: a demo project that exists only on this machine (env set here wins over .env.local).
  ...(authEmulator ? {
    FIREBASE_AUTH_EMULATOR_HOST: EMULATOR_HOST, NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST: EMULATOR_HOST,
    FIREBASE_PROJECT_ID: "demo-sara-royal", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-sara-royal", NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo-sara-royal.firebaseapp.com",
    NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key", NEXT_PUBLIC_FIREBASE_APP_ID: "1:000000000000:web:demo",
  } : {}),
};
const next = spawn(path.join(root, "node_modules", ".bin", "next"), ["dev", "--webpack", "-p", String(PORT)], { cwd: root, env, stdio: "inherit" });

let stopping = false;
const stop = (code = 0) => {
  if (stopping) return; stopping = true;
  next.kill("SIGTERM");
  if (mongod) mongod.kill("SIGTERM");
  setTimeout(() => process.exit(code), 1500);
};
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
next.on("exit", (code) => stop(code ?? 0));
