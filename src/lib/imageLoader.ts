// Dependency-free helpers that turn a stored Cloudinary photo URL into a resized, modern-format delivery URL.
// Used by SmartImage (next/image custom loader). Unit-tested in tests/image-loader.unit.test.mjs.
//
//   https://res.cloudinary.com/<cloud>/image/upload/v123/sara-royal/IMG.jpg
//   -> https://res.cloudinary.com/<cloud>/image/upload/f_auto,q_auto:good,c_limit,w_640/v123/sara-royal/IMG.jpg
//
// f_auto  : WebP / AVIF where the browser supports it (the stored original is never changed)
// q_auto  : Cloudinary's perceptual quality (":good" keeps product photos crisp)
// c_limit : never enlarges a photo that is already smaller than the requested width
// w_<n>   : the requested width rounded up to one of WIDTH_STEPS
// Nothing is changed for URLs that already carry a transformation, for non-Cloudinary hosts, or for SVG / GIF files.

export const CLOUDINARY_HOST = "res.cloudinary.com";
const UPLOAD = "/image/upload/";
// next/image asks for ~16 different widths. Cloudinary builds each (photo, width, format) the first time it is requested (about
// 1.3 s) and serves it from cache afterwards (about 0.1 s) - and counts each one as a transformation - so the requested width is
// rounded UP to one of a few steps. Fewer variants means more cache hits and less Cloudinary quota used; the photo is never
// smaller than the layout needs.
export const WIDTH_STEPS = [128, 256, 384, 640, 828, 1080, 1440, 1920] as const;
const MIN_WIDTH = WIDTH_STEPS[0];
const MAX_WIDTH = WIDTH_STEPS[WIDTH_STEPS.length - 1];

export function snapWidth(width: number): number {
  const w = Number.isFinite(width) ? width : MIN_WIDTH;
  return WIDTH_STEPS.find((step) => step >= w) ?? MAX_WIDTH;
}

/** A photo stored on Cloudinary (https, res.cloudinary.com, an /image/upload/ delivery path). */
export function isCloudinaryUploadUrl(src: unknown): src is string {
  if (typeof src !== "string" || src.length > 2048) return false;
  try {
    const u = new URL(src);
    return u.protocol === "https:" && u.hostname === CLOUDINARY_HOST && u.pathname.includes(UPLOAD);
  } catch {
    return false;
  }
}

const VERSION = /^v\d+$/;
const TRANSFORM = /^[a-z]{1,4}_[^/,]+(,[a-z]{1,4}_[^/,]+)*$/i;

/** Resized delivery URL for the requested pixel width; the original URL when it should not be changed. */
export function cloudinaryResizedUrl(src: string, width: number, quality = "auto:good"): string {
  if (!isCloudinaryUploadUrl(src)) return src;
  const u = new URL(src);
  if (/\.(svg|gif)$/i.test(u.pathname)) return src;
  const at = u.pathname.indexOf(UPLOAD) + UPLOAD.length;
  const first = u.pathname.slice(at).split("/")[0];
  if (!VERSION.test(first) && TRANSFORM.test(first)) return src; // already transformed: respect it
  const w = snapWidth(width);
  u.pathname = `${u.pathname.slice(0, at)}f_auto,q_${quality},c_limit,w_${w}/${u.pathname.slice(at)}`;
  return u.toString();
}
