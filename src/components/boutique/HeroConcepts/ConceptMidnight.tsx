"use client";

// CONCEPT 1 — "Midnight Cinema". One immersive, full-bleed frame. The photograph is graded into the navy page: its own blurred colours
// glow behind it, a gradient carries the left edge into the type, nothing is boxed or framed.
import Image from "next/image";
import { motion } from "framer-motion";
import { couture, useReveal, Stage, Ctas, ScrollCue, CONCEPT_COPY as C } from "./shared";
// PREVIEW ASSET (not a Sara Royal product shot): see the replacement brief in the review notes.
import photo from "../../../../public/images/hero-preview/PREVIEW-c1-brown-embroidered-suit.jpg";

export default function ConceptMidnight() {
  const r = useReveal();
  return (
    <Stage>
    <section className={`hc hc1 ${couture.variable}`} aria-labelledby="hc1_title">
      <div className="hc1_atmos" aria-hidden="true">
        <Image src={photo} alt="" fill sizes="80px" quality={40} className="hc1_atmos_img" />
      </div>
      <motion.div className="hc1_photo" {...r.settle}>
        <Image src={photo} alt="A model in a bronze embroidered salwar suit with a sheer, embroidered dupatta" fill priority fetchPriority="high" placeholder="blur" sizes="(max-width: 767px) 100vw, 58vw" className="hc1_photo_img" />
      </motion.div>
      <div className="hc1_grade" aria-hidden="true" />

      <div className="hc1_inner">
        <div className="hc1_copy">
          <motion.span className="hc_rule" aria-hidden="true" {...r.draw(0.1)} />
          <h1 id="hc1_title" className="hc_title hc_serif">
            <span className="hc_mask"><motion.span className="hc_line" {...r.line(0.2)}>{C.line1}</motion.span></span>
            <span className="hc_mask"><motion.span className="hc_line" {...r.line(0.34)}>{C.line2}<em>{C.accent}</em></motion.span></span>
          </h1>
          <motion.p className="hc_sub" {...r.rise(0.8)}>{C.subtitle}</motion.p>
          <Ctas rise={r.rise} />
        </div>
      </div>
      <ScrollCue />
    </section>
    </Stage>
  );
}
