"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/**
 * Mounts `children` only when the spot is about to scroll into view (`rootMargin` ahead). Until then it keeps a placeholder of the
 * section's usual height, so nothing below jumps. `warm` (optional): data the section needs, requested first (quietly, 4 s at most) so the
 * section appears already filled, with no loading flash. Used for Home sections far below the fold that load their own data and
 * JavaScript (reels, reviews, services...): their requests and code wait until a visitor actually gets near them.
 */
export default function DeferUntilVisible({ children, phoneHeight, desktopHeight, rootMargin = "800px 0px", warm }: { children: ReactNode; phoneHeight: number; desktopHeight: number; rootMargin?: string; warm?: () => Promise<unknown> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (on) return undefined;
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === "undefined") { void Promise.resolve().then(() => setOn(true)); return undefined; }
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        const ready = warm ? Promise.race([warm(), new Promise((r) => setTimeout(r, 4000))]) : Promise.resolve();
        void ready.catch(() => undefined).then(() => setOn(true));
      }
    }, { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [on, rootMargin, warm]);
  if (on) return <>{children}</>;
  return <div ref={ref} className="defer_placeholder" aria-hidden="true" style={{ "--ph-m": `${phoneHeight}px`, "--ph-d": `${desktopHeight}px` } as CSSProperties} />;
}
