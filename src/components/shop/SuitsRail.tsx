"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Container } from "react-bootstrap";
import SuitCard from "./SuitCard";
import type { PublicSuitListItem } from "@/lib/shopApi";
import "./shop.scss";

// phones: a card is 78% of the screen (max 290px) in the swipeable row; tablets 2 across; desktop 4 across
const RAIL_SIZES = "(max-width: 575px) min(78vw, 290px), (max-width: 991px) 50vw, 25vw";

type Props = { label: string; title: string; subtitle?: string; items: PublicSuitListItem[]; id?: string };

/** One card of the row. The first two always have their photos; the others request theirs only when they are about to be seen. */
function RailItem({ suit, first }: { suit: PublicSuitListItem; first: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(first);
  useEffect(() => {
    const el = ref.current;
    if (near || !el) return undefined;
    if (typeof IntersectionObserver === "undefined") { void Promise.resolve().then(() => setNear(true)); return undefined; }
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: "400px 300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  return (
    // same photo / design thumbnails as Collections; on Home the chosen design also carries into Choose Design / View Details
    <div ref={ref} className="shop_rail_item"><SuitCard suit={suit} gallery designLinks sizes={RAIL_SIZES} deferPhotos={!near} /></div>
  );
}

/**
 * Home-page section for a list of suits (see HomeSuitRails, which decides which suits go where).
 * Phones: one swipeable row of larger cards (the next card peeks in); from 576px: a centred grid, 2 across, 4 across from 992px.
 */
export default function SuitsRail({ label, title, subtitle, items, id }: Props) {
  if (items.length === 0) return null;
  return (
    <section className="shop_rail" id={id} aria-labelledby={id ? `${id}-title` : undefined}>
      <Container>
        <div className="shop_rail_head">
          <span className="shop_eyebrow">{label}</span>
          <h2 className="shop_rail_title" id={id ? `${id}-title` : undefined}>{title}</h2>
          {subtitle && <p className="shop_rail_sub">{subtitle}</p>}
        </div>
        <div className="shop_rail_track">
          {items.map((s, i) => <RailItem key={s.id} suit={s} first={i < 2} />)}
        </div>
        <div className="text-center mt-4"><Link href="/collections" className="shop_btn shop_btn_outline">Shop all suits</Link></div>
      </Container>
    </section>
  );
}

/** Same section while the suits are loading: it holds the rail's height, so the sections below do not jump when the cards arrive. */
export function SuitsRailSkeleton({ label, title, subtitle, id }: Omit<Props, "items">) {
  return (
    <section className="shop_rail" id={id} aria-busy="true">
      <Container>
        <div className="shop_rail_head">
          <span className="shop_eyebrow">{label}</span>
          <h2 className="shop_rail_title">{title}</h2>
          {subtitle && <p className="shop_rail_sub">{subtitle}</p>}
        </div>
        <div className="shop_rail_track" aria-hidden="true">
          {Array.from({ length: 4 }, (_, i) => <div key={i} className="shop_rail_item"><div className="shop_skeleton shop_rail_skeleton" /></div>)}
        </div>
      </Container>
    </section>
  );
}
