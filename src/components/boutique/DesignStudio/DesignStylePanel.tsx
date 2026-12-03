"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import Image from "@/components/common/SmartImage/SmartImage";
import CommonButton from "@/components/common/ui/commonButton/CommonButton";
import DesignStudioLightboxModal from "@/components/common/Modal/DesignStudioLightboxModal/DesignStudioLightboxModal";
import { BoutiqueWhatsAppIcon } from "@/assets/icons/svgIcon";
import { useDesignSubcategories } from "@/hooks/useDesignStudio";
import type { DesignCategory, DesignSubcategory, StudioDesign } from "@/lib/admin/types";
import { buildDesignStudioWhatsAppUrl } from "@/utils/whatsapp";

/** The seeded text every style started with ("X — Category design inspiration at Sara Royal Boutique."): replaced by a real sentence. */
export const styleBlurb = (sub: Pick<DesignSubcategory, "name" | "description">, category: Pick<DesignCategory, "name">) => {
  const own = (sub.description ?? "").trim();
  if (own && !/design inspiration at Sara Royal Boutique\.?$/i.test(own) && !/inspiration from Sara Royal Boutique/i.test(own)) return own;
  return `${sub.name} from our ${category.name} collection. Send us this style on WhatsApp with your fabric and measurements and our tailors will stitch it for you.`;
};

/** The style's reference picture as a design object, so the existing zoom viewer can show it. */
const asDesign = (category: DesignCategory, sub: DesignSubcategory, blurb: string): StudioDesign => ({
  id: `style-${sub.id}`, title: sub.name, slug: sub.slug, categoryId: category.id, categorySlug: category.slug, categoryName: category.name,
  subcategoryId: sub.id, subcategorySlug: sub.slug, subcategoryName: sub.name, shortDescription: blurb, fullDescription: blurb,
  thumbnailImage: sub.image || category.image || "", galleryImages: [], tags: [], stitchingPrice: "", fabricRecommendation: "", deliveryTimeline: "",
  featured: false, trending: false, newArrival: false, bridalSpecial: false, homepageShow: false, activeStatus: true, displayOrder: sub.displayOrder ?? 0,
  seoTitle: "", seoDescription: "", seoKeywords: "",
});

type Props = { category: DesignCategory; subcategory: DesignSubcategory };

/**
 * The style page's reference panel: the style's own picture (tap to zoom), what it is, a WhatsApp enquiry, and the other styles of the
 * category. Every style has a page, but only some have catalogue designs, so this panel is what the page is about.
 */
const DesignStylePanel: React.FC<Props> = ({ category, subcategory: fromPage }) => {
  const [zoom, setZoom] = useState<StudioDesign | null>(null);
  const { subcategories } = useDesignSubcategories(category.slug);
  // The page itself is built from the code catalogue; the picture (and text) an admin saved live in the database, so prefer those.
  const subcategory = useMemo(() => {
    const live = subcategories.find((s) => s.slug === fromPage.slug);
    return live ? { ...fromPage, image: live.image || fromPage.image, description: live.description ?? fromPage.description } : fromPage;
  }, [subcategories, fromPage]);
  const blurb = useMemo(() => styleBlurb(subcategory, category), [subcategory, category]);
  const src = subcategory.image || category.image || "";
  const others = useMemo(() => {
    const list = subcategories.filter((s) => s.slug !== subcategory.slug);
    const at = subcategories.findIndex((s) => s.slug === subcategory.slug);
    return list.length > 8 && at >= 0 ? [...list.slice(at), ...list.slice(0, at)].slice(0, 8) : list.slice(0, 8);
  }, [subcategories, subcategory.id]);

  return (
    <section className="ds_section ds_style_panel" aria-label={`${subcategory.name} style reference`}>
      <div className="container">
        <div className="ds_style_panel_grid">
          <button type="button" className="ds_style_panel_media" onClick={() => setZoom(asDesign(category, subcategory, blurb))} aria-label={`Zoom the ${subcategory.name} reference image`} aria-haspopup="dialog">
            {src && (
              <Image src={src} alt={`${subcategory.name} style reference`} fill priority sizes="(max-width: 767px) 92vw, 460px" className="ds_style_panel_image" />
            )}
          </button>
          <div className="ds_style_panel_text">
            <span className="section_label">Style Reference</span>
            <h2 className="ds_style_panel_title">Get {subcategory.name} stitched</h2>
            <p className="ds_style_panel_blurb">Send this style on WhatsApp with your fabric and your measurements, and our tailors will stitch it to your fit.</p>
            <p className="ds_style_panel_note">Style reference for inspiration. Your garment is stitched to your own measurements and fabric.</p>
            <CommonButton
              role="link"
              to={buildDesignStudioWhatsAppUrl(`${subcategory.name} (${category.name})`)}
              target="_blank"
              rel="noopener noreferrer"
              className="ds_card_btn ds_card_btn_wa ds_style_panel_cta"
              svgIcon={<BoutiqueWhatsAppIcon width={16} height={16} />}
            >
              Stitch This Style
            </CommonButton>
          </div>
        </div>

        {others.length > 0 && (
          <div className="ds_style_more">
            <h3 className="ds_style_more_title">More {category.name}</h3>
            <ul className="ds_style_more_list">
              {others.map((s) => (
                <li key={s.id}>
                  <Link href={`/design-studio/${category.slug}/${s.slug}`} className="ds_style_more_item">
                    <span className="ds_style_more_thumb">
                      <Image src={s.image || category.image || "/images/punjabi_1.jpg"} alt="" fill sizes="(max-width: 575px) 30vw, 140px" className="ds_style_more_image" />
                    </span>
                    <span className="ds_style_more_name">{s.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <DesignStudioLightboxModal design={zoom} related={[]} onClose={() => setZoom(null)} />
    </section>
  );
};

export default DesignStylePanel;
