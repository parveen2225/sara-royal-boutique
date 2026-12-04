"use client";

// CONCEPT 3 — "Couture Lookbook". A designer's lookbook spread: type on navy, a tall model plate, and a narrow atelier plate that
// says "stitching" without a word. Plates meet on hairlines; nothing floats. Phones get a dedicated full-bleed composition.
import Image from "next/image";
import { motion } from "framer-motion";
import { couture, useReveal, Stage, Ctas, ScrollCue, CONCEPT_COPY as C } from "./shared";
// PREVIEW ASSETS (not Sara Royal product shots): see the replacement brief in the review notes.
import model from "../../../../public/images/hero-preview/PREVIEW-c3-rose-printed-suit.jpg";
import atelier from "../../../../public/images/hero-preview/PREVIEW-c3-atelier-stitching.jpg";

export default function ConceptLookbook() {
  const r = useReveal();
  return (
    <Stage>
    <section className={`hc hc3 ${couture.variable}`} aria-labelledby="hc3_title">
      <div className="hc3_inner">
        <div className="hc3_copy">
          <motion.span className="hc_rule" aria-hidden="true" {...r.draw(0.1)} />
          <h1 id="hc3_title" className="hc_title hc_serif">
            <span className="hc_mask"><motion.span className="hc_line" {...r.line(0.2)}>Elegance</motion.span></span>
            <span className="hc_mask"><motion.span className="hc_line" {...r.line(0.3)}>in Every</motion.span></span>
            <span className="hc_mask"><motion.span className="hc_line" {...r.line(0.4)}><em>Stitch.</em></motion.span></span>
          </h1>
          <motion.p className="hc_sub" {...r.rise(0.85)}>{C.subtitle}</motion.p>
          <Ctas rise={r.rise} />
        </div>

        <motion.div className="hc3_model" {...r.settle}>
          <Image src={model} alt="A model in a rose and gold block-printed kurta with palazzo trousers" fill priority fetchPriority="high" placeholder="blur" sizes="(max-width: 767px) 100vw, 36vw" className="hc3_model_img" />
        </motion.div>
        <div className="hc3_atelier" aria-hidden="true">
          <Image src={atelier} alt="" fill sizes="(max-width: 1200px) 22vw, 300px" className="hc3_atelier_img" />
        </div>
      </div>
      <ScrollCue />
    </section>
    </Stage>
  );
}
