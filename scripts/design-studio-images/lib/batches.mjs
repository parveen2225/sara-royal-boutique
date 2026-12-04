// Shared helpers for the import / generate tools: where the assets live, which batches exist, prompt text, exclusions.
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import { EXCLUDED_CATEGORIES, EXCLUDED_STYLES } from "../styles.mjs";

// DS_ASSETS_ROOT (tests/automation) or the real ../design-studio-assets/ next to the repo.
export const assetsRoot = () => (process.env.DS_ASSETS_ROOT ? path.resolve(process.env.DS_ASSETS_ROOT) : new URL("../../../../design-studio-assets", import.meta.url).pathname);
export const IMAGE_EXT = /\.(png|jpe?g|webp)$/i;
export const stemOf = (file) => file.replace(IMAGE_EXT, "");
export const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
export const stamp = () => new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

export function loadBatches(root = assetsRoot()) {
  const dir = path.join(root, "prompts");
  if (!fs.existsSync(dir)) throw new Error(`No prompts/ folder in ${root}. Run manifest.mjs and prompts.mjs first.`);
  return fs.readdirSync(dir).filter((f) => /^\d.*\.json$/.test(f)).sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))
    .map((b) => ({ id: b.batch, title: b.title, slots: b.slots }));
}

// Why a file name is NOT allowed in (services the boutique does not offer, e.g. Handwork). Null = allowed.
export function excludedReason(stem) {
  const [cat, style] = stem.toLowerCase().split("__");
  if (EXCLUDED_CATEGORIES.includes(cat)) return `"${cat}" is not a Sara Royal Boutique service (hidden from the public Design Studio)`;
  if (style && EXCLUDED_STYLES.includes(`${cat}/${style}`)) return `"${cat}/${style}" is not a boutique service (hidden from the public Design Studio)`;
  return null;
}

// The prompt text of each slot of a batch, parsed from prompts/<batch>.md ({ "<file name>": "<prompt>" }).
export function promptTexts(batchId, root = assetsRoot()) {
  const f = path.join(root, "prompts", `${batchId}.md`); const out = {};
  if (!fs.existsSync(f)) return out;
  for (const m of fs.readFileSync(f, "utf8").matchAll(/Save as: `([^`]+)`\s*\n\s*```\n([\s\S]*?)\n```/g)) out[m[1]] = m[2].trim();
  return out;
}

// One-line fix hint per blocking flag, appended to a retry prompt.
export function retryHint(flags = []) {
  const f = flags.join(" | ");
  const h = [];
  if (/GREEN/.test(f)) h.push("The background must be warm ivory, not green.");
  if (/LOW-RES/.test(f)) h.push("Create it at full portrait size (1024x1536).");
  if (/WRONG ORIENTATION/.test(f)) h.push("It must be a tall portrait, not landscape or square.");
  const d = f.match(/DUPLICATE of ([\w/-]+)/); if (d) h.push(`It must look clearly different from the "${d[1]}" image: different cut, shape and colour.`);
  if (/EXPOSURE/.test(f)) h.push("Use bright, even studio lighting (not too dark, not washed out).");
  if (/SOFT/.test(f)) h.push("Make it sharp and in focus.");
  return h.join(" ");
}
