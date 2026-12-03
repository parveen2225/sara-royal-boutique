"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "@/components/common/SmartImage/SmartImage";
import { Container } from "react-bootstrap";
import GalleryLightboxModal from "@/components/common/Modal/GalleryLightboxModal/GalleryLightboxModal";
import { useGallery } from "@/hooks/useGallery";
import { GALLERY_CATEGORIES, type GalleryCategory } from "@/lib/admin/types";
import "./GalleryPage.scss";
import { getBusinessPhone } from "@/lib/businessPhone";

type FilterValue = "All" | GalleryCategory;

/** Photos shown at first and added by each "Show more": the page no longer downloads the whole portfolio at once. */
const PAGE_SIZE = 12;

const GalleryPage: React.FC = () => {
  const [filter, setFilter] = useState<FilterValue>("All");
  const [lightboxItem, setLightboxItem] = useState<{ image: string; title: string } | null>(
    null,
  );
  const { items, isLoading, hasError } = useGallery(filter === "All" ? undefined : filter);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const moreRef = useRef<HTMLDivElement>(null);
  const shown = items.slice(0, visibleCount);
  const hasMore = items.length > visibleCount;

  // Progressive loading: the next batch is added shortly before the visitor reaches the end. The button below does the same
  // for keyboard users and when IntersectionObserver is unavailable.
  useEffect(() => {
    const el = moreRef.current;
    if (!el || !hasMore || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setVisibleCount((n) => n + PAGE_SIZE);
    }, { rootMargin: "0px 0px 1000px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, visibleCount]);

  const filters = useMemo(() => ["All" as const, ...GALLERY_CATEGORIES], []);

  return (
    <div className="boutique_page gallery_page">

      <section className="gallery_page_hero">
        <div className="gallery_page_hero_bg" />
        <Container className="gallery_page_hero_inner">
          <span className="section_label">Portfolio</span>
          <h1>Our Work Gallery</h1>
          <p>
            Explore bridal, anarkali, party wear, kurti, and plazo creations crafted with
            boutique precision at Sara Royal.
          </p>
        </Container>
      </section>

      <section className="gallery_page_content py-section">
        <Container>
          <div className="gallery_filters" role="tablist" aria-label="Gallery categories">
            {filters.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={filter === cat}
                className={`gallery_filter_btn ${filter === cat ? "is_active" : ""}`}
                onClick={() => { setFilter(cat); setVisibleCount(PAGE_SIZE); }}
              >
                {cat}
              </button>
            ))}
          </div>

          {isLoading ? (
            <div className="gallery_skeleton_grid" aria-hidden="true">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="gallery_skeleton_item" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="gallery_empty text-center" role="status">
              <p>{hasError ? "We couldn’t load the gallery right now." : "No gallery images in this category yet."}</p>
              <a href={`https://wa.me/${getBusinessPhone()}`} target="_blank" rel="noopener noreferrer">Ask us to share our latest work</a>
            </div>
          ) : (
            <>
            <div className="gallery_shop_grid">
              {shown.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  className="gallery_shop_card"
                  onClick={() => {
                    const image = item.image?.trim();
                    if (image) setLightboxItem({ image, title: item.title || item.category });
                  }}
                  aria-label={`View ${item.title || item.category}`}
                >
                  <div className="gallery_shop_image_wrap">
                    <Image
                      src={item.image}
                      alt={item.title || item.category}
                      fill
                      className="gallery_shop_image"
                      sizes="(max-width: 576px) 100vw, (max-width: 991px) 50vw, 25vw"
                      priority={index < 2}
                      loading={index < 2 ? undefined : "lazy"}
                      unoptimized={item.image.startsWith("http")}
                    />
                    <span className="gallery_masonry_overlay">
                      <span className="gallery_masonry_category">{item.category}</span>
                      {item.title && (
                        <span className="gallery_masonry_title">{item.title}</span>
                      )}
                    </span>
                  </div>
                </button>
              ))}
            </div>
            <div className="gallery_more" ref={moreRef}>
              <p className="gallery_more_count" role="status" aria-live="polite">
                Showing {shown.length} of {items.length} {items.length === 1 ? "photo" : "photos"}
              </p>
              {hasMore && (
                <button type="button" className="gallery_more_btn" onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}>
                  Show more
                </button>
              )}
            </div>
            </>
          )}
        </Container>
      </section>

      {lightboxItem?.image && <GalleryLightboxModal
        show={!!lightboxItem}
        image={lightboxItem.image}
        title={lightboxItem.title}
        onClose={() => setLightboxItem(null)}
      />}

    </div>
  );
};

export default GalleryPage;
