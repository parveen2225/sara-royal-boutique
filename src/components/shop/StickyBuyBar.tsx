"use client";

import Link from "next/link";
import { formatInrPaise } from "@/lib/money";
import "./shop.scss";

export type StickyBuyBarProps = {
  /** Shown only when true (the page hides it while the inline buttons, the footer or a dialog are on screen). */
  visible: boolean;
  salePricePaise: number;
  originalPricePaise: number;
  discountPercent: number;
  /** The selected design's code (e.g. SR-0007-V2); empty for a suit without designs. */
  code: string;
  inStock: boolean;
  /** Another design of this suit is in stock: a sold-out design offers "Choose another design". */
  otherDesignInStock: boolean;
  whatsappDisabled: boolean;
  buying: boolean;
  /** Latest message from adding to the cart / buying (shown for a few seconds). */
  note: string;
  /** A recorded WhatsApp order waiting to be sent. */
  placed: { reference: string; whatsappUrl: string | null } | null;
  onAdd: () => void;
  onBuy: () => void;
  onChooseDesign: () => void;
};

/**
 * Phone-only purchase bar for the suit page: the price of the selected design and the two buying actions, always within reach.
 * It does the same things as the buttons in the page (same handlers), so login-before-WhatsApp, stock limits and the selected
 * design behave identically. Respects the phone's safe areas. Hidden from 768px up (CSS) and when `visible` is false.
 */
export default function StickyBuyBar(p: StickyBuyBarProps) {
  const sold = !p.inStock;
  return (
    <div className={`shop_buybar ${p.visible ? "is_on" : ""}`} role="region" aria-label="Buy this suit" aria-hidden={!p.visible || undefined} inert={!p.visible || undefined}>
      <div className="shop_buybar_info">
        <span className="shop_buybar_price">
          <strong>{formatInrPaise(p.salePricePaise)}</strong>
          {p.discountPercent > 0 && <s aria-label={`Original price ${formatInrPaise(p.originalPricePaise)}`}>{formatInrPaise(p.originalPricePaise)}</s>}
          {p.discountPercent > 0 && <span className="shop_badge shop_badge_discount">{p.discountPercent}% off</span>}
        </span>
        {p.code && <span className="shop_buybar_code">{p.code}</span>}
      </div>
      <p className="shop_buybar_note" role="status" aria-live="polite">
        {p.placed ? <>Order <strong>{p.placed.reference}</strong> is ready to send</>
          : p.note ? <>{p.note} <Link href="/cart">View cart</Link></>
          : sold ? (p.otherDesignInStock ? "This design is sold out." : "Out of stock right now.") : ""}
      </p>
      <div className="shop_buybar_actions">
        {p.placed ? (
          <>
            {p.placed.whatsappUrl && <a className="shop_btn shop_btn_wa" href={p.placed.whatsappUrl} target="_blank" rel="noopener noreferrer">Continue to WhatsApp</a>}
            <Link className="shop_btn" href={`/my-account/orders/${p.placed.reference}`}>My Orders</Link>
          </>
        ) : sold ? (
          p.otherDesignInStock
            ? <button type="button" className="shop_btn shop_btn_solid" onClick={p.onChooseDesign}>Choose another design</button>
            : <button type="button" className="shop_btn shop_btn_solid" disabled>Out of stock</button>
        ) : (
          <>
            <button type="button" className="shop_btn shop_btn_solid" onClick={p.onAdd}>Add to Cart</button>
            <button type="button" className="shop_btn shop_btn_wa" onClick={p.onBuy} disabled={p.whatsappDisabled || p.buying} aria-busy={p.buying || undefined}>{p.buying ? "Checking…" : "Buy on WhatsApp"}</button>
          </>
        )}
      </div>
    </div>
  );
}
