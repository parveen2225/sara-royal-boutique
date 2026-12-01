#!/usr/bin/env node
// Read-only preview of the LIVE product catalogue in the LOCAL development database. See scripts/catalog-sync-lib.mjs for
// the safety guarantees (GET-only on the public product API; writes only to a MongoDB on this machine).
//
//   npm run dev:preview                       -> start the preview backend (:3001, database sara_preview); it syncs on first start
//   npm run dev:sync-catalog                  -> refresh the local copy from the live catalogue (the local MongoDB must be running)
//   npm run dev:sync-catalog -- --verify      -> compare the live API with the local backend's API (:3001) field by field
//   options: --source https://sararoyalboutique.com   --db sara_preview   --port 27018   --local http://localhost:3001
import { MongoClient } from "mongodb";
import {
  DEFAULT_PREVIEW_DB, DEFAULT_SOURCE, assertLocalTarget, compareCatalogues, makeReader, readLiveCatalogue, summarise, writeLocalCatalogue,
} from "./catalog-sync-lib.mjs";

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback; };
const source = arg("--source", DEFAULT_SOURCE);
const dbName = arg("--db", DEFAULT_PREVIEW_DB);
const port = Number(arg("--port", process.env.DEV_DB_PORT || 27018));
const localBackend = arg("--local", `http://localhost:${process.env.DEV_PORT || 3001}`);
const log = (m) => console.log(m);

if (process.argv.includes("--verify")) {
  log(`Comparing the live catalogue (${source}) with the local backend (${localBackend}) — GET requests only.`);
  const live = await readLiveCatalogue(makeReader(source), log);
  const local = await readLiveCatalogue(makeReader(localBackend, { local: true, delayMs: 0 }), () => {});
  const diffs = compareCatalogues(live, local);
  log(`\nlive: ${live.listed.length} suits [${live.listed.map((s) => s.sku).join(", ")}]`);
  log(`local: ${local.listed.length} suits [${local.listed.map((s) => s.sku).join(", ")}]`);
  if (diffs.length) { log(`\n${diffs.length} difference(s):`); diffs.slice(0, 40).forEach((d) => log(` - ${d}`)); process.exit(1); }
  log("\nIdentical: SKUs, names, prices, discounts, stock, availability, designs, photos and thumbnails all match.");
  process.exit(0);
}

const uri = `mongodb://127.0.0.1:${port}`;
assertLocalTarget(uri, dbName);
let client;
try { client = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 4000 }); }
catch { console.error(`No local MongoDB on 127.0.0.1:${port}. Start the preview backend first (npm run dev:preview), then run this again.`); process.exit(1); }
const hello = await client.db("admin").command({ hello: 1 });
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(hello.me ?? `127.0.0.1:${port}`)) throw new Error("Not a local MongoDB; refusing to continue.");

log(`Reading the live catalogue from ${source} (public API, GET only)…`);
const catalogue = await readLiveCatalogue(makeReader(source), log);
const result = await writeLocalCatalogue(client.db(dbName), catalogue);
log(`\nLocal copy written to mongodb://127.0.0.1:${port}/${dbName}: ${result.suits} suits, ${result.variants} designs, ${result.categories} categories.`);
log(summarise(catalogue.listed));
log("\nNot copied: customers, orders, admin accounts, the real WhatsApp number (a placeholder is used). Photos load from the live image CDN.");
await client.close();
