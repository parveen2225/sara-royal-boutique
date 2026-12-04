// Source "chatgpt-export:<zip|folder>": the official "Export data" ZIP from ChatGPT (Settings > Data controls > Export data).
// It is the only route that tells us WHICH prompt produced WHICH image, so files are matched by the prompt that was pasted
// (prompts/<batch>.md), not by guessing from names or order. Retries ("regenerate ... must be a deep V") inherit the slot of the
// last prompt in the same chat; if a slot has several versions the latest is imported and the others are only counted.
// NOTE: the layout is based on OpenAI's help article and community descriptions (conversations*.json with a `mapping` of messages,
// image_asset_pointer parts, image files named after the file id). It is tested against a synthetic export only; if a real export
// differs the tool says so and imports nothing, it never half-guesses.
import fs from "node:fs"; import path from "node:path";
import { openZip } from "./zip.mjs"; import { IMAGE_EXT, promptTexts } from "./batches.mjs";

const EXPORT_LIMITS = { entries: 100000, entryBytes: 400 * 1024 * 1024, totalBytes: 64 * 1024 * 1024 * 1024 };
const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
const idCore = (s) => s.toLowerCase().replace(/^[a-z-]+:\/\//, "").replace(/^file[-_]/, "").replace(/[-_]/g, "");

function walk(d, depth = 0) { const out = []; for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isSymbolicLink() || e.name.startsWith(".")) continue; const a = path.join(d, e.name); if (e.isDirectory()) { if (depth < 4) out.push(...walk(a, depth + 1)); } else out.push(a); } return out; }

export async function resolveChatGptExport(src, staging, batches, root) {
  const abs = path.resolve(src); if (!fs.existsSync(abs)) throw new Error(`export not found: ${src}`);
  let convs = [], images = [], readImage, close = () => {};
  if (fs.statSync(abs).isDirectory()) {
    const all = walk(abs);
    for (const f of all.filter((f) => /(^|[\\/])conversations(-\d+)?\.json$/.test(f))) convs.push(...[].concat(JSON.parse(fs.readFileSync(f, "utf8"))));
    images = all.filter((f) => IMAGE_EXT.test(f)).map((f) => ({ key: path.basename(f), ref: f, mtime: fs.statSync(f).mtimeMs })); readImage = (i) => fs.readFileSync(i.ref);
  } else {
    const z = openZip(abs, EXPORT_LIMITS); close = z.close;
    for (const e of z.entries.filter((e) => !e.isDir && /(^|\/)conversations(-\d+)?\.json$/.test(e.name))) convs.push(...[].concat(JSON.parse(z.read(e).toString("utf8"))));
    images = z.entries.filter((e) => !e.isDir && IMAGE_EXT.test(e.name)).map((e) => ({ key: e.name.split("/").pop(), ref: e, mtime: e.mtime })); readImage = (i) => z.read(i.ref);
  }
  try {
    if (!convs.length) throw new Error("no conversations*.json found: this does not look like a ChatGPT export (or its layout changed)");
    const prompts = []; for (const b of batches) for (const [file, text] of Object.entries(promptTexts(b.id, root))) { const s = b.slots.find((x) => x.file === file); if (s) prompts.push({ n: norm(text), batch: b.id, file, slot: s.slot }); }
    const found = new Map(); const notes = []; let imgMsgs = 0;
    for (const c of convs) {
      const msgs = Object.values(c.mapping ?? {}).map((n) => n.message).filter(Boolean).sort((a, b) => (a.create_time ?? 0) - (b.create_time ?? 0));
      let cur = null;
      for (const m of msgs) {
        const parts = m.content?.parts ?? [];
        if (m.author?.role === "user") {
          const text = norm(parts.filter((p) => typeof p === "string").join("\n")); if (!text) continue;
          const hit = prompts.filter((p) => text.includes(p.n)); if (hit.length === 1) cur = hit[0]; else if (hit.length > 1) { cur = null; notes.push(`a message in "${(c.title ?? "chat").slice(0, 40)}" contained ${hit.length} prompts: skipped`); }
          continue;
        }
        for (const p of parts) if (p && typeof p === "object" && p.content_type === "image_asset_pointer" && p.asset_pointer) {
          imgMsgs++; if (!cur) { notes.push(`an image in "${(c.title ?? "chat").slice(0, 40)}" followed no known prompt: ignored`); continue; }
          const l = found.get(cur.file) ?? { cur, versions: [] }; l.versions.push({ id: idCore(p.asset_pointer), t: m.create_time ?? 0 }); found.set(cur.file, l);
        }
      }
    }
    if (!imgMsgs) throw new Error("the export has conversations but no generated images in them (images are included only in some exports)");
    fs.mkdirSync(staging, { recursive: true }); const files = [];
    for (const { cur, versions } of found.values()) {
      versions.sort((a, b) => b.t - a.t);
      const v = versions.find((x) => images.some((i) => i.key.toLowerCase().replace(/[-_]/g, "").includes(x.id)));
      if (!v) { notes.push(`${cur.file}: image file not found inside the export`); continue; }
      const img = images.find((i) => i.key.toLowerCase().replace(/[-_]/g, "").includes(v.id)); const bytes = readImage(img);
      const name = cur.file.replace(IMAGE_EXT, "") + path.extname(img.key); const out = path.join(staging, `${files.length}-${name}`); fs.writeFileSync(out, bytes, { flag: "wx" });
      files.push({ abs: out, name, size: bytes.length, mtime: v.t * 1000, from: "chatgpt-export" });
      if (versions.length > 1) notes.push(`${cur.file}: ${versions.length} versions in the chat, the latest was imported`);
    }
    return { kind: "chatgpt-export", label: "chatgpt-export", files, skipped: notes };
  } finally { close(); }
}
