#!/usr/bin/env node
// Targeted index migration: ONLY the two unique indexes of the Invoice collection (invoiceId, orderRef).
//
//   node --env-file=.env.local scripts/sync-invoice-indexes.mjs            -> DRY RUN (default): reads the index list and counts only
//   CONFIRM_INVOICE_INDEXES=yes node --env-file=.env.local scripts/sync-invoice-indexes.mjs --apply
//                                                                          -> creates the missing ones (needs BOTH --apply and the variable)
//
// Safety: it only ever creates; it touches no other collection; it reads no document content (only counts and, when the collection is
// not empty, a count of duplicate values); it refuses to create a unique index while duplicates exist; the connection string is never
// printed. Creating an index on an empty collection is instant and takes no meaningful lock.
import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI?.trim();
if (!uri) { console.error("Set MONGODB_URI (for example with --env-file=.env.local)."); process.exit(1); }
const apply = process.argv.includes("--apply");
if (apply && process.env.CONFIRM_INVOICE_INDEXES !== "yes") { console.error("Refusing to apply: set CONFIRM_INVOICE_INDEXES=yes together with --apply."); process.exit(1); }
const host = (uri.match(/@([^/?]+)/)?.[1] ?? uri.match(/\/\/([^/?]+)/)?.[1] ?? "unknown").replace(/^[^.]+/, "<cluster>");

const WANTED = [{ key: { invoiceId: 1 }, name: "invoiceId_1" }, { key: { orderRef: 1 }, name: "orderRef_1" }];
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 20000, appName: "invoice-index-migration" });
await client.connect();
const db = client.db();
const coll = db.collection("invoices");
console.log(`${apply ? "[APPLY]" : "[DRY RUN]"} target: ${host} / database ${db.databaseName} / collection invoices`);

const exists = (await db.listCollections({ name: "invoices" }, { nameOnly: true }).toArray()).length > 0;
const have = exists ? await coll.indexes() : [];
const docs = exists ? await coll.estimatedDocumentCount() : 0;
console.log(`collection exists: ${exists}; documents: ${docs}; existing indexes: ${have.map((i) => i.name).join(", ") || "none"}`);

const present = (w) => have.some((i) => JSON.stringify(i.key) === JSON.stringify(w.key) && i.unique === true);
const missing = WANTED.filter((w) => !present(w));
console.log(`missing unique indexes: ${missing.map((m) => m.name).join(", ") || "none (nothing to do)"}`);

let blocked = false;
if (docs > 0) {
  for (const m of missing) {
    const field = Object.keys(m.key)[0];
    const r = await coll.aggregate([{ $group: { _id: `$${field}`, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $count: "duplicates" }], { maxTimeMS: 20000 }).toArray();
    const n = r[0]?.duplicates ?? 0;
    console.log(`duplicate ${field} values: ${n}`);
    if (n > 0) blocked = true;
  }
}
if (!missing.length) { await client.close(); process.exit(0); }
if (blocked) { console.error("Duplicates exist: not creating unique indexes. Nothing was changed."); await client.close(); process.exit(2); }
if (!apply) { console.log(`Dry run: would create ${missing.map((m) => `${m.name} (unique)`).join(" and ")} on "invoices". Nothing was changed.`); await client.close(); process.exit(0); }

for (const m of missing) {
  await coll.createIndex(m.key, { unique: true, name: m.name });
  console.log(`created ${m.name} (unique)`);
}
console.log("after:", (await coll.indexes()).map((i) => `${i.name}${i.unique ? " (unique)" : ""}`).join(", "));
await client.close();
