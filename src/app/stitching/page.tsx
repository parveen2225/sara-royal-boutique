import CollectionsPage from "@/pages/CollectionsPage/CollectionsPage";
import MeasurementsGuideSection from "@/components/boutique/HomePageSections/MeasurementsGuideSection/MeasurementsGuideSection";

export const metadata = {
  title: "Stitching Designs — Sara Royal Boutique",
  description: "Browse our custom stitching designs by service: lawn, formal, bridal, casual and embroidered suits — all custom stitched.",
};

// The original "Collections" experience (stitching designs by service), kept intact and moved here.
// "How to measure" now lives on this page instead of the Home page.
export default function Stitching() {
  return (
    <>
      <CollectionsPage />
      <MeasurementsGuideSection />
    </>
  );
}
