import connectMongo, { isMongoConfigured } from "@/lib/mongodb";
import DesignCategory from "@/models/DesignCategory";
import DesignSubcategory from "@/models/DesignSubcategory";
import { approvedOnlyMode, isApprovedImage } from "@/data/designStudioHidden";

/**
 * Approved-only preview mode (see data/designStudioHidden.ts): a style whose picture is not approved yet is not public, so its page
 * answers 404 exactly like a hidden style does. Outside the preview mode this always returns true and runs no query.
 * If the database cannot be read the page is allowed (the API routes decide what the lists show).
 */
export async function isStylePubliclyVisible(categorySlug: string, styleSlug: string): Promise<boolean> {
  if (!approvedOnlyMode() || !isMongoConfigured()) return true;
  try {
    await connectMongo();
    const cat = await DesignCategory.findOne({ slug: categorySlug }).select("_id").lean();
    if (!cat) return true; // not a database category: leave it to the static catalogue
    const style = await DesignSubcategory.findOne({ categoryId: cat._id, slug: styleSlug }).select("image isActive").lean();
    if (!style) return true;
    return style.isActive !== false && isApprovedImage(style.image);
  } catch {
    return true;
  }
}
