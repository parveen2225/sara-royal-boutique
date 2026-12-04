// Image sources for import.mjs. Every source ends up as a list of candidate image files in a FRESH staging folder (or, for a plain
// folder, read in place and never modified). Nothing here talks to ChatGPT, Cloudinary, the database or the live site.
//   <folder>             local folder (also a synced Google Drive / Dropbox / OneDrive folder)
//   <file>.zip           local ZIP (extracted safely: see lib/zip.mjs)
//   https://host/x.zip   download; optional bearer token from env DS_IMPORT_TOKEN (never printed, sent to the first host only)
//   rclone:<remote>:<path>   any storage the person already authenticated with `rclone config` (Drive, Dropbox, OneDrive, S3, ...)
import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process"; import { Readable } from "node:stream"; import { pipeline } from "node:stream/promises";
import { openZip } from "./zip.mjs"; import { IMAGE_EXT } from "./batches.mjs";

const LOCAL = ["localhost", "127.0.0.1", "[::1]"]; // plain http is accepted for these only (tests, a local file server)
const MAX_DOWNLOAD = (+process.env.DS_IMPORT_MAX_MB || 600) * 1024 * 1024;
const safeName = (n) => path.basename(n.replace(/\\/g, "/")).replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "file";

export function sniffImage(file) { // real image by magic bytes, whatever the extension says
  const fd = fs.openSync(file, "r"); const b = Buffer.alloc(12); fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd);
  if (b.readUInt32BE(0) === 0x89504e47) return "png"; if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp"; return null;
}
const isImageBytes = (b) => (b.length > 12 && ((b.readUInt32BE(0) === 0x89504e47) || (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) || (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP")));

// Extract the images of a ZIP into dest. Returns { files, skipped }.
export function extractZipImages(zipFile, dest, limits) {
  fs.mkdirSync(dest, { recursive: true }); const z = openZip(zipFile, limits); const files = [], skipped = [];
  try {
    z.entries.forEach((e, i) => {
      if (e.isDir) return; const base = e.name.split("/").pop();
      if (/^__MACOSX\//.test(e.name) || base.startsWith(".") || base.startsWith("._")) return;
      if (!IMAGE_EXT.test(base)) { skipped.push(`${base}: not an image file`); return; }
      const bytes = z.read(e); if (!isImageBytes(bytes)) { skipped.push(`${base}: extension says image but the content is not`); return; }
      const out = path.join(dest, `${String(i).padStart(4, "0")}-${safeName(base)}`); fs.writeFileSync(out, bytes, { flag: "wx" });
      files.push({ abs: out, name: base, size: bytes.length, mtime: e.mtime });
    });
  } finally { z.close(); }
  return { files, skipped };
}

// Walk a folder: images are returned as-is, ZIPs found inside are extracted into staging (one level), symlinks and _folders are ignored.
export function collectImages(dir, staging, depth = 0) {
  const files = [], skipped = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isSymbolicLink() || e.name.startsWith(".") || e.name === "__MACOSX" || e.name === "node_modules") continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name.startsWith("_") || depth >= 3) continue; const r = collectImages(abs, staging, depth + 1); files.push(...r.files); skipped.push(...r.skipped); continue; }
    if (/\.zip$/i.test(e.name) && depth <= 1) { try { const r = extractZipImages(abs, path.join(staging, `zip-${files.length}-${safeName(e.name)}`)); files.push(...r.files.map((f) => ({ ...f, origin: e.name }))); skipped.push(...r.skipped); } catch (err) { skipped.push(`${e.name}: ${err.message}`); } continue; }
    if (!IMAGE_EXT.test(e.name)) continue;
    if (!sniffImage(abs)) { skipped.push(`${e.name}: extension says image but the content is not`); continue; }
    const st = fs.statSync(abs); files.push({ abs, name: e.name, size: st.size, mtime: st.mtimeMs });
  }
  return { files, skipped };
}

async function download(url, dest) {
  const first = new URL(url); const local = LOCAL.includes(first.hostname);
  if (first.protocol !== "https:" && !(local && first.protocol === "http:")) throw new Error("only https:// sources are allowed");
  const token = process.env.DS_IMPORT_TOKEN; let cur = first;
  for (let hop = 0; hop < 5; hop++) {
    const headers = { "user-agent": "design-studio-import" }; if (token && cur.origin === first.origin) headers.authorization = `Bearer ${token}`;
    const res = await fetch(cur, { headers, redirect: "manual" });
    if ([301, 302, 303, 307, 308].includes(res.status)) { cur = new URL(res.headers.get("location"), cur); if (cur.protocol !== "https:" && !LOCAL.includes(cur.hostname)) throw new Error("redirected to a non-https location"); continue; }
    if (!res.ok) throw new Error(`download failed: HTTP ${res.status} from ${first.host}`);
    if (+res.headers.get("content-length") > MAX_DOWNLOAD) throw new Error(`download is larger than ${MAX_DOWNLOAD / 1048576} MB`);
    let n = 0; const cap = new TransformStream({ transform(chunk, c) { n += chunk.length; if (n > MAX_DOWNLOAD) c.error(new Error(`download is larger than ${MAX_DOWNLOAD / 1048576} MB`)); else c.enqueue(chunk); } });
    await pipeline(Readable.fromWeb(res.body.pipeThrough(cap)), fs.createWriteStream(dest, { flags: "wx" })); return;
  }
  throw new Error("too many redirects");
}

// -> { label, files, skipped, kind }
export async function resolveSource(spec, staging) {
  fs.mkdirSync(staging, { recursive: true });
  if (/^https?:\/\//i.test(spec)) {
    const u = new URL(spec); const dest = path.join(staging, safeName(u.pathname.split("/").pop() || "download")); await download(spec, dest);
    const label = path.basename(u.pathname) || u.host;
    if (sniffImage(dest)) { const st = fs.statSync(dest); return { kind: "url", label, files: [{ abs: dest, name: label, size: st.size, mtime: st.mtimeMs }], skipped: [] }; }
    const r = extractZipImages(dest, path.join(staging, "x")); return { kind: "url", label, ...r };
  }
  if (/^rclone:/i.test(spec)) {
    const remote = spec.slice(7); if (!/^[\w.-]+:/.test(remote)) throw new Error("rclone source must look like rclone:<remote>:<path>");
    const dl = path.join(staging, "rclone");
    const r = spawnSync("rclone", ["copy", remote, dl, "--max-size", "60M", "--max-transfer", "1G", "--include", "*.{png,jpg,jpeg,webp,zip}"], { encoding: "utf8" });
    if (r.error?.code === "ENOENT") throw new Error("rclone is not installed. Install it (https://rclone.org), run `rclone config` once to log in to your storage, then retry.");
    if (r.status !== 0) throw new Error(`rclone failed (exit ${r.status}): ${(r.stderr || "").trim().split("\n").slice(-2).join(" ").slice(0, 300)}`);
    return { kind: "rclone", label: remote.split(/[:/]/).filter(Boolean).pop() ?? "rclone", ...collectImages(dl, staging) };
  }
  const abs = path.resolve(spec); if (!fs.existsSync(abs)) throw new Error(`source not found: ${spec}`);
  const st = fs.statSync(abs);
  if (st.isDirectory()) return { kind: "folder", label: path.basename(abs), ...collectImages(abs, staging) };
  if (/\.zip$/i.test(abs)) return { kind: "zip", label: path.basename(abs), ...extractZipImages(abs, path.join(staging, "zip")) };
  if (IMAGE_EXT.test(abs) && sniffImage(abs)) return { kind: "file", label: path.basename(abs), files: [{ abs, name: path.basename(abs), size: st.size, mtime: st.mtimeMs }], skipped: [] };
  throw new Error("source must be a folder, a .zip, an image, an https:// URL or rclone:<remote>:<path>");
}
