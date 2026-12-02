import { Suspense } from "react";
import SuitCollectionsPage from "@/pages/SuitCollectionsPage/SuitCollectionsPage";

export const metadata = {
  title: "Unstitched Suits Collection — Sara Royal Boutique",
  description: "Shop premium unstitched ladies suit fabrics. Order on WhatsApp, delivered all over India. Stitching available.",
};

// The page is drawn in the browser, so the server HTML would otherwise be an empty <main> with the footer right under the header,
// and the footer would jump out of view when the products arrive. The full-height placeholder keeps the footer below the fold.
export default function Collections() {
  return (
    <Suspense fallback={<div className="boutique_page shop_page shop_page_pending" aria-busy="true" />}>
      <SuitCollectionsPage />
    </Suspense>
  );
}
