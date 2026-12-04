// Minimal, dependency-free ZIP reader for UNTRUSTED archives (e.g. a ZIP a person downloaded from ChatGPT or a shared drive).
// - Entry names are never used as file paths: callers get bytes and decide the destination themselves (no zip-slip).
// - Hard limits on entry count, per-entry size and total size, enforced while inflating (zip-bomb safe).
// - Encrypted, split and ZIP64 archives are refused with a clear message instead of being half-read.
import fs from "node:fs"; import zlib from "node:zlib";

export const ZIP_LIMITS = { entries: 2000, entryBytes: 60 * 1024 * 1024, totalBytes: 1024 * 1024 * 1024 };

export function openZip(file, limits = ZIP_LIMITS) {
  const fd = fs.openSync(file, "r"); const size = fs.fstatSync(fd).size;
  const readAt = (pos, len) => { const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, pos); return b; };
  const close = () => fs.closeSync(fd);
  try {
    if (size < 22) throw new Error("not a ZIP file (too small)");
    // End Of Central Directory: scan the last 64 KB + 22 bytes for its signature
    const tailLen = Math.min(size, 65557); const tail = readAt(size - tailLen, tailLen); let e = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error("not a ZIP file (no end-of-archive record)");
    const disk = tail.readUInt16LE(e + 4), cdDisk = tail.readUInt16LE(e + 6), count = tail.readUInt16LE(e + 10), cdSize = tail.readUInt32LE(e + 12), cdOff = tail.readUInt32LE(e + 16);
    if (disk !== 0 || cdDisk !== 0) throw new Error("split (multi-part) ZIP files are not supported");
    if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) throw new Error("ZIP64 archives are not supported (re-zip with fewer/smaller files)");
    if (count > limits.entries) throw new Error(`ZIP has ${count} entries (limit ${limits.entries})`);
    if (cdOff + cdSize > size) throw new Error("corrupt ZIP (central directory out of range)");
    const cd = readAt(cdOff, cdSize); const entries = []; let p = 0, total = 0;
    for (let i = 0; i < count; i++) {
      if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) throw new Error("corrupt ZIP (bad central directory entry)");
      const flags = cd.readUInt16LE(p + 8), method = cd.readUInt16LE(p + 10), csize = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24);
      const nameLen = cd.readUInt16LE(p + 28), extraLen = cd.readUInt16LE(p + 30), commentLen = cd.readUInt16LE(p + 32), offset = cd.readUInt32LE(p + 42);
      const name = cd.subarray(p + 46, p + 46 + nameLen).toString(flags & 0x800 ? "utf8" : "latin1");
      // DOS date/time -> a sortable timestamp (used only as an ordering hint)
      const dt = cd.readUInt16LE(p + 12), dd = cd.readUInt16LE(p + 14);
      const mtime = new Date(1980 + (dd >> 9), ((dd >> 5) & 15) - 1, dd & 31, dt >> 11, (dt >> 5) & 63, (dt & 31) * 2).getTime();
      p += 46 + nameLen + extraLen + commentLen;
      const isDir = name.endsWith("/");
      if (!isDir) { total += usize; if (usize > limits.entryBytes) throw new Error(`entry "${name.slice(0, 80)}" is ${Math.round(usize / 1048576)} MB (limit ${limits.entryBytes / 1048576} MB)`); }
      entries.push({ name, flags, method, csize, usize, offset, mtime, isDir });
    }
    if (total > limits.totalBytes) throw new Error(`ZIP expands to ${Math.round(total / 1048576)} MB (limit ${limits.totalBytes / 1048576} MB)`);
    const read = (en) => {
      if (en.flags & 1) throw new Error(`entry "${en.name}" is encrypted`);
      const h = readAt(en.offset, 30); if (h.readUInt32LE(0) !== 0x04034b50) throw new Error(`corrupt ZIP (bad local header for "${en.name}")`);
      const start = en.offset + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
      if (start + en.csize > size) throw new Error(`corrupt ZIP (entry "${en.name}" out of range)`);
      const raw = readAt(start, en.csize);
      let out;
      if (en.method === 0) out = raw;
      else if (en.method === 8) out = zlib.inflateRawSync(raw, { maxOutputLength: Math.min(limits.entryBytes, en.usize + 1) });
      else throw new Error(`entry "${en.name}" uses unsupported compression method ${en.method}`);
      if (out.length !== en.usize) throw new Error(`corrupt ZIP (size mismatch for "${en.name}")`);
      return out;
    };
    return { entries, read, close };
  } catch (err) { close(); throw err; }
}
