"use client";

// CONCEPT 2 — "Ivory Maison". Editorial and asymmetric. The model stands directly on the page (the studio wall melts into the ivory
// via multiply; on navy it becomes a soft spotlight), and an oversized serif headline reaches across into her space.
import Image from "next/image";
import { motion } from "framer-motion";
import { couture, useReveal, Stage, Ctas, CONCEPT_COPY as C } from "./shared";
// PREVIEW ASSET (not a Sara Royal product shot): see the replacement brief in the review notes.
import photo from "../../../../public/images/hero/DEV-PREVIEW-hero-replace-with-approved-photo.jpg";

export default function ConceptIvory() {
  const r = useReveal();
  return (
    <Stage>
    <section className={`hc hc2 ${couture.variable}`} aria-labelledby="hc2_title">
      <div className="hc2_glow" aria-hidden="true" />
      <motion.div className="hc2_photo" {...r.settle}>
        <Image src={photo} alt="A model in a floral printed salwar suit with a matching dupatta" fill priority fetchPriority="high" placeholder="blur" sizes="(max-width: 767px) 92vw, 44vw" className="hc2_photo_img" />
      </motion.div>

      <p className="hc2_side" aria-hidden="true">Unstitched Suits <b /> Personalized Stitching</p>

      <div className="hc2_inner">
        <div className="hc2_copy">
          <motion.span className="hc_rule" aria-hidden="true" {...r.draw(0.1)} />
          <h1 id="hc2_title" className="hc_title hc_serif">
            <span className="hc_mask"><motion.span className="hc_line" {...r.line(0.2)}>{C.line1}</motion.span></span>
            <span className="hc_mask"><motion.span className="hc_line" {...r.line(0.34)}>{C.line2}<em>{C.accent}</em></motion.span></span>
          </h1>
          <motion.p className="hc_sub" {...r.rise(0.8)}>{C.subtitle}</motion.p>
          <Ctas rise={r.rise} />
        </div>
      </div>
    </section>
    </Stage>
  );
}
