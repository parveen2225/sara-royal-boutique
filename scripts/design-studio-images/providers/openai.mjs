// OpenAI Images API provider (POST /v1/images/generations). The model and price come from the environment (see lib/spend.mjs); nothing is
// hard-coded because both change. NOT exercised against the live API in this repo (no key, no spending allowed): tested with a local mock server.
export async function generate({ prompt, model, size, quality, apiKey, baseUrl }) {
  const base = (baseUrl || "https://api.openai.com").replace(/\/$/, ""); const u = new URL(base);
  if (u.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(u.hostname)) throw new Error("DS_IMAGE_BASE_URL must be https (or localhost for tests)");
  if (!apiKey) throw new Error("no API key: set DS_IMAGE_API_KEY (or OPENAI_API_KEY)");
  const body = { model, prompt, size, n: 1 }; if (quality) body.quality = quality;
  const res = await fetch(`${base}/v1/images/generations`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` }, body: JSON.stringify(body) });
  const text = await res.text(); let j; try { j = JSON.parse(text); } catch { j = null; }
  const redact = (s) => String(s).split(apiKey).join("***");
  if (!res.ok) throw new Error(`provider error HTTP ${res.status}: ${redact(j?.error?.message ?? text.slice(0, 200))}`);
  const d = j?.data?.[0]; if (d?.b64_json) return Buffer.from(d.b64_json, "base64");
  if (d?.url) { const r = await fetch(d.url); if (!r.ok) throw new Error(`could not fetch the generated image (HTTP ${r.status})`); return Buffer.from(await r.arrayBuffer()); }
  throw new Error("provider returned no image");
}
