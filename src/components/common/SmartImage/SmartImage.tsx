"use client";

import Image, { type ImageLoaderProps, type ImageProps } from "next/image";
import { cloudinaryResizedUrl, isCloudinaryUploadUrl } from "@/lib/imageLoader";

const cloudinaryLoader = ({ src, width }: ImageLoaderProps) => cloudinaryResizedUrl(src, width);

/**
 * next/image with the right delivery per source, so callers no longer need `unoptimized`:
 *   - Cloudinary photos : resized + WebP/AVIF straight from Cloudinary's CDN (see lib/imageLoader.ts)
 *   - everything else   : exactly what `next/image` did before (`unoptimized` is still honoured, e.g. avatar services)
 * It takes the same props as next/image.
 */
export default function SmartImage({ unoptimized, loader, ...props }: ImageProps) {
  // `alt` is a required prop of ImageProps and arrives in `props`; the lint rule cannot see through the spread.
  /* eslint-disable jsx-a11y/alt-text */
  if (isCloudinaryUploadUrl(props.src)) return <Image {...props} loader={cloudinaryLoader} unoptimized={false} />;
  return <Image {...props} loader={loader} unoptimized={unoptimized} />;
  /* eslint-enable jsx-a11y/alt-text */
}
