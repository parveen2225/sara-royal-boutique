import test from "node:test";
import assert from "node:assert/strict";
import { WIDTH_STEPS, cloudinaryResizedUrl, isCloudinaryUploadUrl, snapWidth } from "../src/lib/imageLoader.ts";

const base = "https://res.cloudinary.com/demo/image/upload";

test("Cloudinary photos get f_auto, q_auto:good, c_limit and the requested width in front of the version", () => {
  assert.equal(cloudinaryResizedUrl(`${base}/v1780116202/sara-royal/IMG_7084.jpg`, 640), `${base}/f_auto,q_auto:good,c_limit,w_640/v1780116202/sara-royal/IMG_7084.jpg`);
  assert.equal(cloudinaryResizedUrl(`${base}/sara-royal/IMG.png`, 828), `${base}/f_auto,q_auto:good,c_limit,w_828/sara-royal/IMG.png`);
});

test("the original is kept: no transformation is added twice, SVG / GIF / foreign hosts are untouched", () => {
  const done = `${base}/c_fill,w_300/v1/a.jpg`;
  assert.equal(cloudinaryResizedUrl(done, 640), done);
  assert.equal(cloudinaryResizedUrl(`${base}/f_auto/v1/a.jpg`, 640), `${base}/f_auto/v1/a.jpg`);
  for (const u of [`${base}/v1/a.svg`, `${base}/v1/a.gif`, "https://images.unsplash.com/photo.jpg", "/images/local.jpg", "data:image/png;base64,AAAA"]) assert.equal(cloudinaryResizedUrl(u, 640), u);
});

test("widths snap UP to a few steps (fewer Cloudinary variants, never smaller than asked); a folder that merely looks like a word is not mistaken for a transformation", () => {
  assert.match(cloudinaryResizedUrl(`${base}/v1/a.jpg`, 3840), /w_1920\//);
  assert.match(cloudinaryResizedUrl(`${base}/v1/a.jpg`, 3), /w_128\//);
  assert.match(cloudinaryResizedUrl(`${base}/v1/a.jpg`, 383.6), /w_384\//);
  assert.match(cloudinaryResizedUrl(`${base}/v1/a.jpg`, 750), /w_828\//);
  for (const w of [16, 48, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840]) { const s = snapWidth(w); assert.ok(WIDTH_STEPS.includes(s) && (s >= w || s === 1920), `${w} -> ${s}`); }
  assert.equal(new Set([16, 32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840].map(snapWidth)).size, 8, "Next's 16 widths collapse to 8 variants");
  assert.match(cloudinaryResizedUrl(`${base}/sara-royal/a.jpg`, 640), /w_640\/sara-royal\/a\.jpg$/);
});

test("only an https res.cloudinary.com delivery URL counts as a Cloudinary photo", () => {
  assert.equal(isCloudinaryUploadUrl(`${base}/v1/a.jpg`), true);
  for (const u of ["http://res.cloudinary.com/demo/image/upload/v1/a.jpg", "https://res.cloudinary.com.evil.com/demo/image/upload/a.jpg", "https://res.cloudinary.com/demo/video/upload/a.mp4", "", null, 5]) assert.equal(isCloudinaryUploadUrl(u), false, String(u));
});
