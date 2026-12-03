#!/usr/bin/env node
// Read-only copy of the LIVE Design Studio (categories, styles, designs) into the LOCAL development database, so the Design Studio
// can be developed and tested with the real names, ids, relationships and images. GET requests to the public API only;
// writes only to a MongoDB on this machine (refuses anything else). Same ObjectIds as production, so ids line up.
//   node scripts/dev-sync-design-studio.mjs [--db sara_preview] [--port 27018] [--source https://sararoyalboutique.com]
import { MongoClient, ObjectId } from "mongodb";
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const source = arg("--source", "https://sararoyalboutique.com").replace(/\/$/, ""); const dbName = arg("--db", "sara_preview"); const port = Number(arg("--port", 27018));
const get = async (p) => { const r = await fetch(`${source}/api/${p}`, { headers: { "User-Agent": "dev-sync-design-studio" } }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return (await r.json()).data; };
const [cats, subs, designs] = await Promise.all([get("design-studio/categories"), get("design-studio/subcategories"), get("design-studio/designs")]);
const client = new MongoClient(`mongodb://127.0.0.1:${port}`); await client.connect(); const db = client.db(dbName);
const oid = (s) => new ObjectId(s); const date = (s) => (s ? new Date(s) : new Date());
const put = async (name, docs) => { const c = db.collection(name); await c.deleteMany({}); if (docs.length) await c.insertMany(docs); return docs.length; };
const n1 = await put("designcategories", cats.map((c) => ({ _id: oid(c.id), name: c.name, slug: c.slug, description: c.description ?? "", image: c.image ?? "", displayOrder: c.displayOrder ?? 0, isActive: c.isActive !== false, createdAt: date(c.createdAt), updatedAt: date(c.updatedAt) })));
const n2 = await put("designsubcategories", subs.map((s) => ({ _id: oid(s.id), categoryId: oid(s.categoryId), name: s.name, slug: s.slug, description: s.description ?? "", image: s.image ?? "", displayOrder: s.displayOrder ?? 0, isActive: s.isActive !== false, createdAt: date(s.createdAt), updatedAt: date(s.updatedAt) })));
const n3 = await put("designs", designs.map((d) => ({ _id: oid(d.id), title: d.title, slug: d.slug, categoryId: oid(d.categoryId), subcategoryId: oid(d.subcategoryId), shortDescription: d.shortDescription ?? "", fullDescription: d.fullDescription ?? "", thumbnailImage: d.thumbnailImage, galleryImages: d.galleryImages ?? [], tags: d.tags ?? [], stitchingPrice: d.stitchingPrice ?? "", fabricRecommendation: d.fabricRecommendation ?? "", deliveryTimeline: d.deliveryTimeline ?? "", featured: !!d.featured, trending: !!d.trending, newArrival: !!d.newArrival, bridalSpecial: !!d.bridalSpecial, homepageShow: !!d.homepageShow, activeStatus: d.activeStatus !== false, displayOrder: d.displayOrder ?? 0, seoTitle: d.seoTitle ?? "", seoDescription: d.seoDescription ?? "", seoKeywords: d.seoKeywords ?? "", createdAt: date(d.createdAt), updatedAt: date(d.updatedAt) })));
console.log(`Local copy written to mongodb://127.0.0.1:${port}/${dbName}: ${n1} categories, ${n2} styles, ${n3} designs.`); await client.close();
