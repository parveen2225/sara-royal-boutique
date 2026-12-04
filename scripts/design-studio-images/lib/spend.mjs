// Spend ledger for the optional image-generation provider. A hard LIFETIME cap (DS_IMAGE_MAX_SPEND_USD) applies across all runs:
// the cost of an image is written to the ledger BEFORE the request is sent and is never refunded (a failed call may still be billed),
// so the ledger is a ceiling on spend, not an estimate of it.
import fs from "node:fs"; import path from "node:path";
import { assetsRoot } from "./batches.mjs";

const file = () => path.join(assetsRoot(), "_state", "spend-ledger.json");
export const readLedger = () => { try { return JSON.parse(fs.readFileSync(file(), "utf8")); } catch { return { entries: [] }; } };
export const totalSpent = (l = readLedger()) => +l.entries.reduce((a, e) => a + (e.usd || 0), 0).toFixed(6);
export function reserve(entry) { // returns a function that marks the entry finished
  const l = readLedger(); const e = { at: new Date().toISOString(), status: "requested", ...entry }; l.entries.push(e);
  fs.mkdirSync(path.dirname(file()), { recursive: true }); const tmp = `${file()}.tmp`; const save = () => { fs.writeFileSync(tmp, JSON.stringify(l, null, 1)); fs.renameSync(tmp, file()); }; save();
  return (status) => { e.status = status; save(); };
}

// Config comes from the environment only. Nothing has a default that spends money: price, cap and model must be stated.
export function readConfig(env = process.env) {
  const need = (k) => { if (!env[k]) throw new Error(`${k} is not set`); return env[k]; };
  const provider = need("DS_IMAGE_PROVIDER"); if (!/^[a-z0-9-]+$/.test(provider)) throw new Error("DS_IMAGE_PROVIDER has an invalid name");
  const num = (k) => { const n = Number(need(k)); if (!(n > 0) || !Number.isFinite(n)) throw new Error(`${k} must be a positive number`); return n; };
  return { provider, apiKey: env.DS_IMAGE_API_KEY || (provider === "openai" ? env.OPENAI_API_KEY : "") || "", model: need("DS_IMAGE_MODEL"), costPerImage: num("DS_IMAGE_COST_PER_IMAGE_USD"), maxSpend: num("DS_IMAGE_MAX_SPEND_USD"),
    maxPerRun: Math.max(1, Math.floor(Number(env.DS_IMAGE_MAX_PER_RUN) || 10)), size: env.DS_IMAGE_SIZE || "1024x1536", quality: env.DS_IMAGE_QUALITY || "", baseUrl: env.DS_IMAGE_BASE_URL || "", confirmed: env.DS_IMAGE_CONFIRM_SPEND === "YES" };
}
