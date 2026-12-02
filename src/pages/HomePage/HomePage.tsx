"use client";

import React from "react";
import { useSyncExternalStore } from "react";
import HeroSection from "@/components/boutique/HeroSection/HeroSection";
import { useHeroBanner } from "@/hooks/useHeroBanner";
import { usePublicProducts, warmPublicProducts } from "@/hooks/usePublicProducts";
import { warmPublicServices } from "@/hooks/usePublicServices";
import { loadingStore } from "@/lib/loading/loadingStore";
import AboutSection from "@/components/boutique/HomePageSections/AboutSection/AboutSection";
import ClassesPromoSection from "@/components/boutique/HomePageSections/ClassesPromoSection/ClassesPromoSection";
import DesignStudioSection from "@/components/boutique/HomePageSections/DesignStudioSection/DesignStudioSection";
import HiringSection from "@/components/boutique/HomePageSections/HiringSection/HiringSection";
import CtaBannerSection from "@/components/boutique/HomePageSections/CtaBannerSection/CtaBannerSection";
import OrderingProcessSection from "@/components/boutique/HomePageSections/OrderingProcessSection/OrderingProcessSection";
import MeasurementsGuideSection from "@/components/boutique/HomePageSections/MeasurementsGuideSection/MeasurementsGuideSection";
import dynamic from "next/dynamic";
import HomeSuitRails from "@/components/shop/HomeSuitRails";
import TrustSection from "@/components/trust/TrustSection";
import DeferUntilVisible from "@/components/common/DeferUntilVisible";
import type { HeroBanner } from "@/lib/admin/types";
import type { PublicSuitListItem } from "@/lib/shopApi";
import "./HomePage.scss";

// Sections far below the fold that load their own data and (carousel) code: their code is only downloaded, and their requests only
// made, when a visitor scrolls near them (DeferUntilVisible). Static sections stay in the first HTML.
const CollectionsSection = dynamic(() => import("@/components/boutique/HomePageSections/CollectionsSection/CollectionsSection"));
const ServicesSection = dynamic(() => import("@/components/ServicesSection"));
const ReelsSection = dynamic(() => import("@/components/boutique/HomePageSections/ReelsSection/ReelsSection"));
const TestimonialsSection = dynamic(() => import("@/components/boutique/HomePageSections/TestimonialsSection/TestimonialsSection"));

// Reads the stitching-design products only once the section is mounted (see DeferUntilVisible), not when Home first loads.
const CollectionsSectionLoader: React.FC<{ isLoading: boolean }> = ({ isLoading }) => {
  const featuredProducts = usePublicProducts().slice(0, 6);
  return <CollectionsSection featuredProducts={featuredProducts} isLoading={isLoading} />;
};

type HomePageProps = {
  /** What the server already read (see app/page.tsx). Missing = loaded in the browser instead. */
  initialHero?: { banner: HeroBanner | null };
  initialRails?: { fresh: PublicSuitListItem[]; featured: PublicSuitListItem[] };
};

const HomePage: React.FC<HomePageProps> = ({ initialHero, initialRails }) => {
  const { banner, isLoading: bannerLoading } = useHeroBanner(initialHero);
  const isLoading = useSyncExternalStore(
    loadingStore.subscribe,
    loadingStore.getSnapshot,
    () => false,
  );

  return (
    <div className="boutique_page home_page">
      <HeroSection banner={banner} bannerLoading={bannerLoading} />
      <HomeSuitRails initial={initialRails} />
      <TrustSection />
      <DeferUntilVisible phoneHeight={1580} desktopHeight={2000} warm={warmPublicProducts}><CollectionsSectionLoader isLoading={isLoading} /></DeferUntilVisible>
      <DeferUntilVisible phoneHeight={3240} desktopHeight={2240} warm={warmPublicServices}><ServicesSection /></DeferUntilVisible>
      <DeferUntilVisible phoneHeight={710} desktopHeight={910}><ReelsSection /></DeferUntilVisible>
      <OrderingProcessSection />
      <MeasurementsGuideSection />
      <AboutSection />
      <DeferUntilVisible phoneHeight={650} desktopHeight={870}><TestimonialsSection /></DeferUntilVisible>
      {/* <DesignStudioSection /> */}
      <ClassesPromoSection />
      {/* <HiringSection /> */}
      <CtaBannerSection />
    </div>
  );
};

export default HomePage;
