import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));

// Why: with Turbopack (the Next 16 default for `next build`) every next/font/google font failed to resolve on Node 26.3.0
// ("next/font/google queries have exactly one entry" -> "Module not found: [next]/internal/font/google/*.module.css"), while the very same code built on
// Node 20, 22 and 24. webpack builds on all of them (verified on 20, 22, 24 and 26) and is the bundler `npm run dev` already uses.
test("the production build uses webpack, like the dev server, so it does not depend on Turbopack's Google-font handling or the Node version", () => {
  assert.match(pkg.scripts.build, /^next build --webpack$/);
  assert.match(pkg.scripts.dev, /--webpack/);
  assert.equal(pkg.dependencies.next, "16.2.3", "Next is pinned; re-verify the build (on the Node used by Vercel) before bumping it");
});
