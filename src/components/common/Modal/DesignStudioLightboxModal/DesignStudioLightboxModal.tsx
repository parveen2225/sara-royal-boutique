"use client";

import React, { useState } from "react";
import Image from "@/components/common/SmartImage/SmartImage";
import { motion } from "framer-motion";
import type { StudioDesign } from "@/lib/admin/types";
import { primaryBadge } from "@/lib/designStudioSections";
import { buildDesignStudioWhatsAppUrl } from "@/utils/whatsapp";
import CommonButton from "@/components/common/ui/commonButton/CommonButton";
import CommonModal from "@/components/common/Modal/CommonModal";
import { BoutiqueWhatsAppIcon } from "@/assets/icons/svgIcon";
import "./DesignStudioLightboxModal.scss";

export type DesignStudioLightboxModalProps = {
  design: StudioDesign | null;
  related?: StudioDesign[];
  onClose: () => void;
  onOpenRelated?: (design: StudioDesign) => void;
};

// One primary badge (same rule as the cards): "New" only for a record that was really created recently.
const DesignStudioLightboxBadges: React.FC<{ design: StudioDesign }> = ({ design }) => {
  const [now] = useState(() => Date.now());
  const kind = primaryBadge(design, now);
  if (!kind) return null;
  const label = { trending: "Trending", featured: "Featured", bridal: "Bridal", new: "New" }[kind];
  return (
    <div className="ds_lb_badges">
      <span className={`ds_lb_badge ds_lb_badge_${kind}`}>{label}</span>
    </div>
  );
};

const DesignStudioLightboxModal: React.FC<DesignStudioLightboxModalProps> = ({
  design,
  related = [],
  onClose,
  onOpenRelated,
}) => {
  const [activeImage, setActiveImage] = useState(0);

  // Show the first image whenever a different design is opened (adjust state during render, not in an effect).
  const [shownDesignId, setShownDesignId] = useState(design?.id);
  if (shownDesignId !== design?.id) {
    setShownDesignId(design?.id);
    setActiveImage(0);
  }

  if (!design) return null;

  const images = [design.thumbnailImage, ...design.galleryImages].filter(
    (img, i, arr) => img && arr.indexOf(img) === i,
  );
  const current = images[activeImage] || design.thumbnailImage;
  const relatedDesigns = related
    .filter((item, i, arr) => item.id !== design.id && arr.findIndex((x) => x.id === item.id) === i)
    .slice(0, 4);

  return (
    <CommonModal
      show={!!design}
      handleClose={onClose}
      heading={design.title}
      className="design_studio_lightbox_modal boutique-modal"
      variant="large"
    >
      <div className="ds_lb_layout">
        <div className="ds_lb_gallery">
          <motion.div
            key={current}
            className="ds_lb_main"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.32 }}
          >
            <Image
              src={current}
              alt={design.title}
              width={900}
              height={1100}
              className="ds_lb_image"
              unoptimized={current.startsWith("http")}
            />
          </motion.div>
          {images.length > 1 && (
            <div className="ds_lb_thumbs">
              {images.map((img, i) => (
                <button
                  key={`${img}-${i}`}
                  type="button"
                  className={`ds_lb_thumb ${i === activeImage ? "is_active" : ""}`}
                  onClick={() => setActiveImage(i)}
                  aria-label={`View image ${i + 1}`}
                >
                  <Image src={img} alt="" width={68} height={84} unoptimized={img.startsWith("http")} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="ds_lb_details">
          <DesignStudioLightboxBadges design={design} />
          <p className="ds_lb_category">
            {design.categoryName} · {design.subcategoryName}
          </p>
          <p className="ds_lb_desc">{design.fullDescription || design.shortDescription}</p>

          {design.tags.length > 0 && (
            <div className="ds_lb_tags">
              {design.tags.map((tag) => (
                <span key={tag} className="ds_lb_tag">
                  {tag}
                </span>
              ))}
            </div>
          )}

          <CommonButton
            role="link"
            to={buildDesignStudioWhatsAppUrl(design.title)}
            target="_blank"
            rel="noopener noreferrer"
            className="boutique_gold_btn ds_lb_cta"
            svgIcon={<BoutiqueWhatsAppIcon width={18} height={18} />}
          >
            Get This Design Stitched
          </CommonButton>
        </div>

        {relatedDesigns.length > 0 && (
          <section className="ds_lb_related" aria-labelledby="ds-lb-related-title">
            <h3 id="ds-lb-related-title" className="ds_lb_related_title">Related Designs</h3>
            <ul className="ds_lb_related_grid">
              {relatedDesigns.map((item) => (
                <li key={item.id} className="ds_lb_related_item">
                  <button type="button" className="ds_lb_related_card" onClick={() => onOpenRelated?.(item)}>
                    <span className="ds_lb_related_media">
                      <Image
                        src={item.thumbnailImage}
                        alt=""
                        fill
                        className="ds_lb_related_img"
                        sizes="(max-width: 575px) 45vw, 180px"
                        unoptimized={item.thumbnailImage.startsWith("http")}
                      />
                    </span>
                    <span className="ds_lb_related_name">{item.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </CommonModal>
  );
};

export default DesignStudioLightboxModal;
