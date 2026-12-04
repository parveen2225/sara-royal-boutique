// File name -> slot matching. Tolerant of the usual download noise ("name (1).png", "name_2.png", wrong case, a slash or single
// underscore instead of "__", the bare style slug), but never guesses: ambiguous names are reported, not assigned.
import { stemOf, excludedReason } from "./batches.mjs";

export function buildIndex(batches) {
  const byStem = new Map(), bySlug = new Map(), cats = new Set();
  for (const b of batches) for (const s of b.slots) {
    const stem = stemOf(s.file).toLowerCase(); if (!byStem.has(stem)) byStem.set(stem, { batch: b.id, slot: s.slot, file: s.file, name: s.name });
    const [cat, style] = stem.split("__"); cats.add(cat); if (style && style !== "cover") { const l = bySlug.get(style) ?? []; l.push(byStem.get(stem)); bySlug.set(style, l); }
  }
  return { byStem, bySlug, cats: [...cats].sort((a, b) => b.length - a.length) };
}

const SUFFIX = [/\s*\(\d+\)$/, /[-_ ]copy(?:[-_ ]?\d+)?$/, /[-_ ]v?\d{1,2}$/, /[-_ ](?:final|image|img)$/];
function variants(base) {
  const out = [base]; let cur = base;
  for (let i = 0; i < 3; i++) { let changed = false; for (const re of SUFFIX) { const n = cur.replace(re, ""); if (n !== cur && n) { cur = n; out.push(cur); changed = true; break; } } if (!changed) break; }
  return out;
}

// -> { status: "matched"|"excluded"|"ambiguous"|"unmatched", entry?, via?, reason?, options? }
export function matchFile(fileName, index) {
  const base = stemOf(fileName.split(/[\\/]/).pop()).toLowerCase().trim();
  const bad = excludedReason(base.replace(/\s*\(\d+\)$/, "")); if (bad) return { status: "excluded", reason: bad };
  const vs = variants(base);
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i];
    if (index.byStem.has(v)) return { status: "matched", entry: index.byStem.get(v), via: i === 0 ? "exact" : "variant" };
    for (const c of index.cats) { // "neck-designs_pot-neck", "neck-designs/pot-neck", "neck-designs - pot-neck"
      const m = v.match(new RegExp(`^${c}[\\s_/\\\\.:-]{1,4}(.+)$`)); if (!m) continue;
      const k = `${c}__${m[1].replace(/\s+/g, "-")}`; if (index.byStem.has(k)) return { status: "matched", entry: index.byStem.get(k), via: "variant" };
      const bad2 = excludedReason(k); if (bad2) return { status: "excluded", reason: bad2 };
    }
  }
  for (const v of vs) { // bare style slug: only when it is unique across the whole catalogue
    const l = index.bySlug.get(v.replace(/\s+/g, "-")); if (!l) continue;
    if (l.length === 1) return { status: "matched", entry: l[0], via: "slug-only" };
    return { status: "ambiguous", reason: `"${v}" exists in several categories`, options: l.map((e) => e.file) };
  }
  return { status: "unmatched" };
}

const RANK = { exact: 0, variant: 1, "slug-only": 2 };
// Several files for one slot: identical bytes collapse; otherwise the best name wins, ties need --prefer newest|largest.
export function pickBest(cands, prefer) {
  const byHash = [...new Map(cands.map((c) => [c.hash, c])).values()];
  const best = Math.min(...byHash.map((c) => RANK[c.via] ?? 3)); let pool = byHash.filter((c) => (RANK[c.via] ?? 3) === best);
  if (pool.length === 1) return { pick: pool[0], conflict: false };
  if (prefer === "newest") pool = [pool.sort((a, b) => b.mtime - a.mtime)[0]];
  else if (prefer === "largest") pool = [pool.sort((a, b) => b.size - a.size)[0]];
  return pool.length === 1 ? { pick: pool[0], conflict: false } : { pick: null, conflict: true, pool };
}

// ChatGPT-style names ("ChatGPT Image Dec 4, 2026, 10_32_11 AM.png", "image-gen-4(20261202-094518).png", "...-3.png"): a sortable key.
export function orderKey(f) {
  const n = f.name; let m;
  if ((m = n.match(/(20\d\d)(\d\d)(\d\d)[-_ ]?(\d\d)(\d\d)(\d\d)/))) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  if ((m = n.match(/([A-Z][a-z]{2}) (\d{1,2}), (20\d\d),? (\d{1,2})_(\d\d)_(\d\d) ?([AP]M)?/))) {
    const mo = "JanFebMarAprMayJunJulAugSepOctNovDec".indexOf(m[1]) / 3; let h = +m[4] % 12; if (m[7] === "PM") h += 12;
    return Date.UTC(+m[3], mo, +m[2], h, +m[5], +m[6]);
  }
  return f.mtime ?? 0;
}
