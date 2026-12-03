import { BoutiqueLocationPinIcon, BoutiqueWhatsAppIcon } from "@/assets/icons/svgIcon";
import { BUSINESS, addressLines, formatPhoneDisplay } from "@/lib/business";
import { getWhatsAppUrl } from "@/utils/whatsapp";
import { getBusinessPhone } from "@/lib/businessPhone";
import "./TrustSection.scss";

/**
 * "Shop with confidence" strip on Home. Only facts the boutique already states on its cart, Collections and Contact pages:
 * delivery and payment wording, the order-confirmation rule, the address and the opening hours. No ratings, review counts,
 * badges or policies are made up here. Server component (no JavaScript needed).
 */
export default function TrustSection() {
  const phone = formatPhoneDisplay(getBusinessPhone());
  const [street, town] = addressLines();
  return (
    <section className="trust_section" aria-labelledby="trust-title">
      <div className="container">
        <div className="trust_head">
          <span className="shop_eyebrow">✦ Order with confidence</span>
          <h2 className="trust_title" id="trust-title">How ordering works</h2>
        </div>
        <ul className="trust_grid">
          <li className="trust_item">
            <h3>Delivered all over India</h3>
            <p>Shipping charges are confirmed on WhatsApp for your PIN code.</p>
          </li>
          <li className="trust_item">
            <h3>Cash on Delivery or Prepaid UPI</h3>
            <p>Payment: Cash on Delivery or Prepaid UPI.</p>
          </li>
          <li className="trust_item">
            <h3>Confirmed on WhatsApp first</h3>
            <p>Nothing is ordered until you send the WhatsApp message and we confirm.</p>
          </li>
          <li className="trust_item">
            <h3>Visit the boutique</h3>
            <address>
              <strong>{BUSINESS.name}</strong>
              <span>{street}</span>
              <span>{town}</span>
            </address>
            <p className="trust_hours">
              {BUSINESS.hours.map((h) => `${h.label} ${h.text}`).join(" · ")}
            </p>
            <a className="trust_link" href={BUSINESS.mapsUrl} target="_blank" rel="noopener noreferrer">
              <BoutiqueLocationPinIcon width={16} height={16} /> Open in Google Maps
            </a>
          </li>
        </ul>
        <div className="trust_support">
          <p>Questions about a suit, fabric or stitching? We reply on WhatsApp{phone ? <> at <strong>{phone}</strong></> : null}.</p>
          <a className="shop_btn shop_btn_wa trust_wa" href={getWhatsAppUrl("Hello Sara Royal Boutique, I have a question.")} target="_blank" rel="noopener noreferrer">
            <BoutiqueWhatsAppIcon width={18} height={18} /> Chat with us on WhatsApp
          </a>
        </div>
      </div>
    </section>
  );
}
