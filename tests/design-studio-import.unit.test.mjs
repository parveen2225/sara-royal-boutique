// Design Studio image import automation: safe ZIP reading, name matching, staged intake, "accepted images never change",
// ordered-match confirmation, ChatGPT export mapping, URL / rclone sources, and the optional paid provider's spend limits.
// Everything runs against a throw-away assets tree (DS_ASSETS_ROOT) with synthetic images; the real design-studio-assets/ is never touched.
import test, { after } from "node:test"; import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import zlib from "node:zlib"; import http from "node:http"; import crypto from "node:crypto";
import sharp from "sharp";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ds-import-")); process.env.DS_ASSETS_ROOT = root;
const S = "../scripts/design-studio-images/";
const { runImport } = await import(S + "import.mjs"); const { runGenerate } = await import(S + "generate.mjs");
const { openZip } = await import(S + "lib/zip.mjs"); const { buildIndex, matchFile } = await import(S + "lib/match.mjs"); const { loadBatches } = await import(S + "lib/batches.mjs");
const servers = []; after(() => { for (const s of servers) s.close(); fs.rmSync(root, { recursive: true, force: true }); });

// ---- helpers ---------------------------------------------------------------------------------------------------
const md5 = (b) => crypto.createHash("md5").update(b).digest("hex");
async function img(seed) { // photo-like synthetic portrait: ivory backdrop + seeded shapes (no green, enough edges to pass the sharpness check)
  let a = (seed * 2654435761) >>> 0; const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pal = ["#8a1c2b", "#1d3a6b", "#c9a227", "#6b2c5a", "#d9825b", "#2a2a2a", "#b04a73"]; let sh = "";
  for (let i = 0; i < 70; i++) { const c = pal[Math.floor(rnd() * pal.length)]; sh += rnd() < 0.5 ? `<rect x="${rnd() * 950}" y="${rnd() * 1450}" width="${20 + rnd() * 160}" height="${20 + rnd() * 160}" fill="${c}"/>` : `<circle cx="${rnd() * 1024}" cy="${rnd() * 1536}" r="${10 + rnd() * 90}" fill="${c}"/>`; }
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><rect width="100%" height="100%" fill="#f2e8d5"/>${sh}</svg>`)).png().toBuffer();
}
function makeZip(entries) { // tiny ZIP writer for tests; entries: {name, data, method?, flags?, usize?}
  const locals = [], cds = []; let off = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name), method = e.method ?? 8, comp = method === 8 ? zlib.deflateRawSync(e.data) : e.data, crc = zlib.crc32(e.data), usize = e.usize ?? e.data.length;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(e.flags ?? 0, 6); lh.writeUInt16LE(method, 8); lh.writeUInt16LE((10 << 11) | (30 << 5), 10); lh.writeUInt16LE(((2026 - 1980) << 9) | (12 << 5) | 4, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(usize, 22); lh.writeUInt16LE(name.length, 26);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(e.flags ?? 0, 8); cd.writeUInt16LE(method, 10); cd.writeUInt16LE((10 << 11) | (30 << 5), 12); cd.writeUInt16LE(((2026 - 1980) << 9) | (12 << 5) | 4, 14); cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(comp.length, 20); cd.writeUInt32LE(usize, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(off, 42);
    locals.push(lh, name, comp); cds.push(cd, name); off += 30 + name.length + comp.length;
  }
  const cdBuf = Buffer.concat(cds); const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10); eocd.writeUInt32LE(cdBuf.length, 12); eocd.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cdBuf, eocd]);
}
const tmp = (n) => path.join(root, "_t", n); const put = (n, buf) => { fs.mkdirSync(path.dirname(tmp(n)), { recursive: true }); fs.writeFileSync(tmp(n), buf); return tmp(n); };
const opts = (source, flags = [], val = {}) => ({ source, flags: new Set(flags), val });
const row = (out, batch, slot) => out.batches.find((b) => b.id === batch).rows.find((r) => r.slot === slot);
const final = (slot) => path.join(root, "final", `${slot}.webp`);

// ---- a throw-away assets tree: 3 demo batches + one already-accepted image -------------------------------------------
const BATCHES = {
  "91-demo-a": [["neck-designs/v-neck", "V Neck"], ["neck-designs/boat-neck", "Boat Neck"], ["neck-designs/pot-neck", "Pot Neck"], ["neck-designs/collar-neck", "Collar Neck"]],
  "92-demo-b": [["sleeves-designs/bell-sleeves", "Bell Sleeves"], ["bridal-designs/heavy-dupatta", "Heavy Dupatta"], ["dupatta-designs/heavy-dupatta", "Heavy Dupatta 2"]],
  "93-demo-c": [["pant-designs/palazzo", "Palazzo"], ["pant-designs/sharara", "Sharara"], ["pant-designs/cigarette-pants", "Cigarette"], ["pant-designs/patiala", "Patiala"]],
};
fs.mkdirSync(path.join(root, "prompts"), { recursive: true });
for (const [id, slots] of Object.entries(BATCHES)) {
  const sl = slots.map(([slot, name], i) => ({ n: i + 1, slot, file: slot.replace("/", "__") + ".png", name, colour: "x" }));
  fs.writeFileSync(path.join(root, "prompts", `${id}.json`), JSON.stringify({ batch: id, title: id, slots: sl }));
  fs.writeFileSync(path.join(root, "prompts", `${id}.md`), `# ${id}\n\n` + sl.map((s) => `## ${String(s.n).padStart(2, "0")}. ${s.name}\nSave as: \`${s.file}\`\n\n\`\`\`\nCreate a photorealistic image: PROMPT-${s.slot.split("/")[1].toUpperCase()} on an ivory backdrop.\n\`\`\`\n`).join("\n"));
}
fs.mkdirSync(path.join(root, "final", "neck-designs"), { recursive: true });
fs.writeFileSync(final("neck-designs/v-neck"), await sharp(await img(1)).resize(1200, 1500, { fit: "cover" }).webp({ quality: 80 }).toBuffer());
const vNeckHash = md5(fs.readFileSync(final("neck-designs/v-neck")));

// ---- ZIP reader --------------------------------------------------------------------------------------------------
test("zip reader: lists and reads entries, decodes dates, never trusts names", () => {
  const f = put("a.zip", makeZip([{ name: "x/one.png", data: Buffer.from("hello world") }, { name: "../../evil.png", data: Buffer.from("e"), method: 0 }, { name: "dir/", data: Buffer.alloc(0), method: 0 }]));
  const z = openZip(f); assert.equal(z.entries.length, 3); assert.equal(z.read(z.entries[0]).toString(), "hello world"); assert.equal(new Date(z.entries[0].mtime).getFullYear(), 2026); assert.ok(z.entries[2].isDir); z.close();
});
test("zip reader: refuses encrypted, oversized, bomb-like, ZIP64 and non-zip input", () => {
  const enc = openZip(put("enc.zip", makeZip([{ name: "a.png", data: Buffer.from("x"), flags: 1 }]))); assert.throws(() => enc.read(enc.entries[0]), /encrypted/); enc.close();
  assert.throws(() => openZip(put("big.zip", makeZip([{ name: "a.png", data: Buffer.alloc(10), usize: 70 * 1024 * 1024 }]))), /limit/);
  const bomb = openZip(put("bomb.zip", makeZip([{ name: "a.bin", data: Buffer.alloc(5 * 1024 * 1024), usize: 100 }]))); assert.throws(() => bomb.read(bomb.entries[0])); bomb.close();
  assert.throws(() => openZip(put("not.zip", Buffer.from("this is not a zip file at all, just text"))), /not a ZIP/);
  assert.throws(() => openZip(put("many.zip", makeZip(Array.from({ length: 5 }, (_, i) => ({ name: `${i}.png`, data: Buffer.from("x") })))), { entries: 3, entryBytes: 1e6, totalBytes: 1e6 }), /entries/);
});

// ---- name matching -----------------------------------------------------------------------------------------------
test("matching: tolerant of download noise, strict about ambiguity and excluded services", () => {
  const idx = buildIndex(loadBatches(root)); const m = (n) => matchFile(n, idx);
  assert.equal(m("neck-designs__v-neck.png").via, "exact");
  for (const n of ["Neck-Designs__V-Neck.PNG", "neck-designs__v-neck (1).png", "neck-designs__v-neck_2.png", "neck-designs__v-neck-copy.jpg", "neck-designs_v-neck.png", "neck-designs/v-neck.webp", "neck-designs - v-neck.png"]) { const r = m(n); assert.equal(r.status, "matched", n); assert.equal(r.entry.slot, "neck-designs/v-neck", n); }
  assert.equal(m("v-neck.png").via, "slug-only");
  assert.equal(m("heavy-dupatta.png").status, "ambiguous");
  assert.equal(m("ChatGPT Image Dec 4, 2026, 10_32_11 AM.png").status, "unmatched");
  for (const n of ["handwork-designs__zardosi.png", "handwork-designs__cover.png", "sleeves-designs__handwork-sleeves.png", "bridal-designs__zardosi-work (1).png"]) assert.equal(m(n).status, "excluded", n);
});

// ---- staged import: ZIP -> inbox -> existing intake --------------------------------------------------------------------
test("zip import stages and validates, keeps accepted images, rejects Handwork, never escapes the staging folder", { timeout: 120000 }, async () => {
  const boat = await img(2);
  const zip = put("91-demo-a-images.zip", makeZip([
    { name: "neck-designs__boat-neck.png", data: boat },
    { name: "Neck-Designs__V-Neck (1).png", data: await img(9) }, // v-neck is already accepted
    { name: "neck-designs__pot-neck.png", data: boat }, // exact duplicate of boat-neck
    { name: "handwork-designs__zardosi-work.png", data: await img(4) },
    { name: "random.png", data: await img(5) }, { name: "notes.txt", data: Buffer.from("hi") }, { name: "fake.png", data: Buffer.from("not an image") }, { name: "../../escape.png", data: await img(6) }, { name: "__MACOSX/._x.png", data: Buffer.from("x") },
  ]));
  const out = await runImport(opts(zip)); assert.equal(out.exit, 0); assert.equal(out.batchHint, "91-demo-a");
  assert.deepEqual(out.skippedAccepted, ["neck-designs/v-neck"]);
  assert.ok(out.rejected.some((r) => /zardosi/.test(r.file) && /not a Sara Royal Boutique service/.test(r.reason)));
  assert.ok(out.unmatched.includes("random.png") && out.unmatched.includes("escape.png"));
  assert.ok(out.notes.some((n) => /fake\.png/.test(n)) && out.notes.some((n) => /notes\.txt/.test(n)));
  assert.equal(row(out, "91-demo-a", "neck-designs/boat-neck").status, "ready");
  assert.equal(row(out, "91-demo-a", "neck-designs/v-neck").status, "accepted-earlier");
  assert.equal(row(out, "91-demo-a", "neck-designs/pot-neck").status, "retry"); assert.match(row(out, "91-demo-a", "neck-designs/pot-neck").why, /DUPLICATE/);
  assert.equal(row(out, "91-demo-a", "neck-designs/collar-neck").status, "pending");
  const retry = fs.readFileSync(path.join(root, "retry", "91-demo-a.md"), "utf8"); assert.match(retry, /PROMPT-POT-NECK/); assert.match(retry, /clearly different/); assert.doesNotMatch(retry, /PROMPT-BOAT/);
  assert.ok(fs.existsSync(path.join(root, "preview", "batch-91-demo-a.jpg"))); assert.ok(fs.existsSync(path.join(root, "inbox/91-demo-a/neck-designs__boat-neck.png")));
  assert.ok(!fs.existsSync(path.join(root, "..", "escape.png")) && !fs.existsSync(path.join(root, "escape.png")));
  assert.ok(!fs.existsSync(final("neck-designs/boat-neck")), "staging must not write final images");
  assert.equal(md5(fs.readFileSync(final("neck-designs/v-neck"))), vNeckHash); assert.equal(out.finalsUnchanged, true);
  assert.ok(!fs.existsSync(path.join(root, "_state")), "staging folder is cleaned up");
});

test("re-importing the same ZIP is idempotent (no duplicate inbox files, same result)", { timeout: 120000 }, async () => {
  const out = await runImport(opts(tmp("91-demo-a-images.zip"))); assert.ok(out.imported.some((i) => i.slot === "neck-designs/boat-neck" && i.action === "already-in-inbox"));
  assert.deepEqual(fs.readdirSync(path.join(root, "inbox/91-demo-a")).filter((n) => /\.png$/.test(n)).sort(), ["neck-designs__boat-neck.png", "neck-designs__pot-neck.png"]);
});

test("accept: --hold keeps an image out of final/, others are written, accepted ones stay identical", { timeout: 120000 }, async () => {
  let out = await runImport(opts(null, ["accept"], { batch: "91-demo-a", hold: "neck-designs/boat-neck" })); assert.equal(out.exit, 0);
  assert.ok(!fs.existsSync(final("neck-designs/boat-neck"))); assert.equal(row(out, "91-demo-a", "neck-designs/boat-neck").status, "held");
  out = await runImport(opts(null, ["accept"], { batch: "91-demo-a" })); assert.equal(row(out, "91-demo-a", "neck-designs/boat-neck").status, "accepted");
  assert.ok(fs.existsSync(final("neck-designs/boat-neck"))); assert.ok(!fs.existsSync(final("neck-designs/pot-neck")), "a failed (duplicate) image never reaches final/");
  assert.equal(md5(fs.readFileSync(final("neck-designs/v-neck"))), vNeckHash); assert.equal(out.finalsUnchanged, true);
  assert.ok(!fs.readdirSync(path.join(root)).some((n) => n.startsWith("_state")) || !fs.readdirSync(path.join(root, "_state")).some((n) => n.startsWith("finals-backup")), "backup removed after a clean run");
});

test("an accepted image changes only when its slot is named with --replace", { timeout: 120000 }, async () => {
  const boatHash = md5(fs.readFileSync(final("neck-designs/boat-neck"))); const dir = path.join(tmp("replace"));
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "neck-designs__v-neck.png"), await img(11));
  let out = await runImport(opts(dir, ["accept"])); assert.deepEqual(out.skippedAccepted, ["neck-designs/v-neck"]); assert.equal(md5(fs.readFileSync(final("neck-designs/v-neck"))), vNeckHash);
  out = await runImport(opts(dir, ["accept"], { replace: "neck-designs/v-neck" })); assert.equal(out.exit, 0);
  assert.notEqual(md5(fs.readFileSync(final("neck-designs/v-neck"))), vNeckHash, "explicit --replace replaced it"); assert.equal(md5(fs.readFileSync(final("neck-designs/boat-neck"))), boatHash, "other images untouched");
});

test("by-order matching maps ChatGPT-named files in time order and cannot be accepted without confirmation", { timeout: 120000 }, async () => {
  const dir = tmp("chatgpt-names"); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "ChatGPT Image Dec 4, 2026, 10_40_00 AM.png"), await img(21)); fs.writeFileSync(path.join(dir, "ChatGPT Image Dec 4, 2026, 10_35_00 AM.png"), await img(22));
  let out = await runImport(opts(dir, [], { batch: "91-demo-a" })); assert.equal(out.mappedByOrder.length, 0, "no --by-order: nothing is guessed"); assert.equal(out.unmatched.length, 2);
  out = await runImport(opts(dir, ["by-order"], { batch: "91-demo-a" })); assert.deepEqual(out.mappedByOrder, [{ file: "ChatGPT Image Dec 4, 2026, 10_35_00 AM.png", slot: "neck-designs/collar-neck" }]); assert.equal(out.unmatched.length, 1);
  out = await runImport(opts(null, ["accept"], { batch: "91-demo-a" })); assert.equal(out.exit, 3); assert.match(out.gate, /BY ORDER/); assert.ok(!fs.existsSync(final("neck-designs/collar-neck")));
  out = await runImport(opts(null, ["accept", "confirm-order"], { batch: "91-demo-a" })); assert.equal(out.exit, 0); assert.ok(fs.existsSync(final("neck-designs/collar-neck")));
});

test("conflicting files for one slot are reported, --prefer resolves, bare slugs only when unique", { timeout: 120000 }, async () => {
  const dir = tmp("conflict"); fs.mkdirSync(dir, { recursive: true }); const a = path.join(dir, "sleeves-designs__bell-sleeves (1).png"), b = path.join(dir, "sleeves-designs__bell-sleeves_2.png");
  fs.writeFileSync(a, await img(31)); fs.writeFileSync(b, await img(32)); fs.utimesSync(a, new Date("2026-12-01"), new Date("2026-12-01")); fs.utimesSync(b, new Date("2026-12-03"), new Date("2026-12-03"));
  fs.writeFileSync(path.join(dir, "heavy-dupatta.png"), await img(33));
  let out = await runImport(opts(dir, ["dry-run"])); assert.equal(out.conflicts.length, 1); assert.equal(out.conflicts[0].slot, "sleeves-designs/bell-sleeves"); assert.ok(out.rejected.some((r) => /several categories/.test(r.reason)));
  assert.ok(!fs.existsSync(path.join(root, "inbox/92-demo-b/sleeves-designs__bell-sleeves.png")), "dry-run copies nothing");
  out = await runImport(opts(dir, [], { prefer: "newest" })); assert.equal(out.conflicts.length, 0); assert.equal(md5(fs.readFileSync(path.join(root, "inbox/92-demo-b/sleeves-designs__bell-sleeves.png"))), md5(fs.readFileSync(b)));
});

// ---- ChatGPT export ------------------------------------------------------------------------------------------------------
test("chatgpt-export maps images by the prompt that produced them (retry inherits the slot, latest version wins)", { timeout: 120000 }, async () => {
  const [i1, i2, up] = [await img(41), await img(42), await img(43)];
  const msg = (role, t, parts) => ({ message: { author: { role }, create_time: t, content: { content_type: "multimodal_text", parts } } });
  const ptr = (id) => ({ content_type: "image_asset_pointer", asset_pointer: id });
  const conv = [{ title: "Palazzo", mapping: {
    a: msg("user", 1, ["Create a photorealistic image: PROMPT-PALAZZO on an ivory backdrop."]), b: msg("assistant", 2, [ptr("file-service://file-AAA111")]),
    c: msg("user", 3, ["Regenerate this exact image, trousers must be wider."]), d: msg("assistant", 4, [ptr("sediment://file_BBB222")]),
    e: msg("user", 5, [ptr("file-service://file-UPLOAD9")]),
  } }, { title: "stray", mapping: { x: msg("assistant", 1, [ptr("file-service://file-STRAY1")]) } }];
  const zip = put("93-demo-c-export.zip", makeZip([{ name: "conversations.json", data: Buffer.from(JSON.stringify(conv)) }, { name: "file-AAA111-uuid.png", data: i1 }, { name: "file_BBB222-uuid.png", data: i2 }, { name: "file-UPLOAD9-x.png", data: up }, { name: "user-1/file-STRAY1-q.png", data: up }]));
  const out = await runImport(opts("chatgpt-export:" + zip, [], { batch: "93-demo-c" })); assert.equal(out.exit, 0);
  assert.deepEqual(out.imported.map((i) => [i.slot, i.from]), [["pant-designs/palazzo", "pant-designs__palazzo.png"]]);
  assert.equal(md5(fs.readFileSync(path.join(root, "inbox/93-demo-c/pant-designs__palazzo.png"))), md5(i2), "the latest version was imported");
  assert.ok(out.notes.some((n) => /2 versions/.test(n)) && out.notes.some((n) => /followed no known prompt/.test(n)));
  assert.equal(row(out, "93-demo-c", "pant-designs/palazzo").status, "ready");
  await assert.rejects(() => runImport(opts("chatgpt-export:" + put("nochat.zip", makeZip([{ name: "x.png", data: i1 }])))), /does not look like a ChatGPT export/);
});

// ---- URL and rclone sources ----------------------------------------------------------------------------------------------
test("https source: token only goes to the first host, never printed; redirects and size are controlled", { timeout: 120000 }, async () => {
  const zipBuf = makeZip([{ name: "pant-designs__sharara.png", data: await img(51) }]); const seen = []; let port;
  const srv = http.createServer((req, res) => { seen.push([req.headers.host.split(":")[0], req.headers.authorization ?? null, req.url.split("?")[0]]);
    if (req.url.startsWith("/redir")) { res.writeHead(302, { location: `http://localhost:${port}/b.zip` }); return res.end(); }
    if (req.url.startsWith("/huge")) { res.writeHead(200, { "content-length": 99999999999 }); return res.end(); } res.writeHead(200, { "content-type": "application/zip" }); res.end(zipBuf); });
  await new Promise((r) => srv.listen(0, r)); servers.push(srv); port = srv.address().port; process.env.DS_IMPORT_TOKEN = "secret-token-xyz";
  const out = await runImport(opts(`http://127.0.0.1:${port}/redir?sig=SUPERSECRET`, [], { batch: "93-demo-c" })); delete process.env.DS_IMPORT_TOKEN;
  assert.equal(seen[0][1], "Bearer secret-token-xyz", "token sent to the first host"); assert.equal(seen[1][0], "localhost"); assert.equal(seen[1][1], null, "token NOT sent to the redirect target");
  const dump = JSON.stringify(out) + fs.readdirSync(path.join(root, "import-reports")).map((f) => fs.readFileSync(path.join(root, "import-reports", f), "utf8")).join(""); assert.ok(!/SUPERSECRET|secret-token-xyz/.test(dump), "no token or signed query in output/reports");
  assert.equal(out.imported[0].slot, "pant-designs/sharara");
  await assert.rejects(() => runImport(opts("ftp://example.com/x.zip")), /source not found/); await assert.rejects(() => runImport(opts("http://example.com/x.zip")), /only https/);
});

test("rclone source: uses the person's own configured remote; missing rclone gives a clear message", { timeout: 120000 }, async () => {
  const bin = tmp("bin"); fs.mkdirSync(bin, { recursive: true }); const remote = tmp("fake-remote"); fs.mkdirSync(remote, { recursive: true }); fs.writeFileSync(path.join(remote, "pant-designs__cigarette-pants.png"), await img(61));
  fs.writeFileSync(path.join(bin, "rclone"), `#!/bin/sh\n[ "$1" = copy ] || exit 9\nmkdir -p "$3" && cp -r "${remote}"/. "$3"/\n`, { mode: 0o755 });
  const old = process.env.PATH; process.env.PATH = `${bin}:${old}`; let out; try { out = await runImport(opts("rclone:mydrive:designs/batch3", [], { batch: "93-demo-c" })); } finally { process.env.PATH = old; }
  assert.equal(out.imported[0].slot, "pant-designs/cigarette-pants");
  process.env.PATH = "/nonexistent"; try { await assert.rejects(() => runImport(opts("rclone:mydrive:x")), /rclone is not installed/); } finally { process.env.PATH = old; }
});

// ---- optional paid provider ------------------------------------------------------------------------------------------------
test("generate: plan-only by default, needs --execute AND confirmation, honours the lifetime cap, redacts the key, stops on failure", { timeout: 120000 }, async () => {
  const png = await img(71); const reqs = []; let failNext = false;
  const srv = http.createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { reqs.push({ auth: req.headers.authorization, body: JSON.parse(b) });
    if (failNext) { res.writeHead(500, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: { message: "boom sk-test-123 leaked" } })); }
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ data: [{ b64_json: png.toString("base64") }] })); }); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); servers.push(srv);
  Object.assign(process.env, { DS_IMAGE_PROVIDER: "openai", DS_IMAGE_MODEL: "test-model", DS_IMAGE_COST_PER_IMAGE_USD: "0.04", DS_IMAGE_MAX_SPEND_USD: "0.10", DS_IMAGE_API_KEY: "sk-test-123", DS_IMAGE_BASE_URL: `http://127.0.0.1:${srv.address().port}` });
  const quiet = { log() {}, validate: false }; const ledger = () => { try { return JSON.parse(fs.readFileSync(path.join(root, "_state", "spend-ledger.json"), "utf8")).entries; } catch { return []; } };
  const dir = path.join(root, "inbox", "93-demo-c"); fs.rmSync(dir, { recursive: true, force: true });
  try {
    let o = await runGenerate({ batch: "93-demo-c", ...quiet }); assert.equal(o.executed, false); assert.equal(reqs.length, 0); assert.equal(ledger().length, 0);
    o = await runGenerate({ batch: "93-demo-c", execute: true, ...quiet }); assert.equal(o.executed, false, "no confirmation env => no spend"); assert.equal(reqs.length, 0);
    process.env.DS_IMAGE_CONFIRM_SPEND = "YES";
    o = await runGenerate({ batch: "93-demo-c", execute: true, ...quiet }); assert.deepEqual(o.generated, ["pant-designs/palazzo", "pant-designs/sharara"], "cap 0.10 / 0.04 => 2 images");
    assert.equal(reqs.length, 2); assert.equal(reqs[0].auth, "Bearer sk-test-123"); assert.equal(reqs[0].body.model, "test-model"); assert.equal(reqs[0].body.size, "1024x1536"); assert.match(reqs[0].body.prompt, /^Create a photorealistic image: PROMPT-PALAZZO/);
    assert.equal(ledger().length, 2); assert.ok(fs.existsSync(path.join(dir, "pant-designs__palazzo.png")));
    o = await runGenerate({ batch: "93-demo-c", execute: true, ...quiet }); assert.deepEqual(o.planned, [], "budget exhausted (0.08 of 0.10 spent): nothing more is planned"); assert.equal(reqs.length, 2);
    process.env.DS_IMAGE_MAX_SPEND_USD = "5"; failNext = true; const lines = [];
    o = await runGenerate({ batch: "93-demo-c", execute: true, log: (l) => lines.push(l), validate: false }); assert.ok(o.failed && o.failed.slot === "pant-designs/cigarette-pants"); assert.equal(reqs.length, 3, "stops at the first failure, no retry");
    assert.ok(!JSON.stringify(lines).includes("sk-test-123") && !JSON.stringify(o).includes("sk-test-123"), "API key redacted from errors"); assert.equal(ledger().at(-1).status, "failed"); assert.equal(ledger().length, 3, "failed call still counted");
    assert.ok(!fs.existsSync(final("pant-designs/palazzo")), "generated images are never accepted automatically");
    delete process.env.DS_IMAGE_COST_PER_IMAGE_USD; await assert.rejects(() => runGenerate({ batch: "93-demo-c", ...quiet }), /DS_IMAGE_COST_PER_IMAGE_USD is not set/);
  } finally { for (const k of Object.keys(process.env)) if (k.startsWith("DS_IMAGE_")) delete process.env[k]; }
});

// ---- guard rails -----------------------------------------------------------------------------------------------------------------
test("the automation contains no upload, database, git or deploy code", () => {
  const dir = new URL("../scripts/design-studio-images/", import.meta.url).pathname; const files = ["import.mjs", "generate.mjs", ...["lib", "providers"].flatMap((d) => fs.readdirSync(path.join(dir, d)).map((f) => `${d}/${f}`))];
  assert.ok(files.length >= 9);
  for (const f of files) { const code = fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n"); assert.doesNotMatch(code, /cloudinary|mongo|\/api\/upload|\/api\/design-studio|git (push|commit)|vercel|firebase/i, f); }
});
