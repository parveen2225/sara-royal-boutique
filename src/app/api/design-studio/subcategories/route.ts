import type { NextRequest } from "next/server";
import connectMongo, { isMongoConfigured } from "@/lib/mongodb";
import DesignCategory from "@/models/DesignCategory";
import DesignSubcategory from "@/models/DesignSubcategory";
import Design from "@/models/Design";
import {
  createSlug,
  formatDesignSubcategory,
  jsonError,
  jsonMessage,
  jsonOk,
} from "@/lib/api/utils";
import { requireAdmin } from "@/lib/auth/guard";
import { getFallbackDesignSubcategories } from "@/data/designStudioFallback";
import { approvedOnlyMode, categorySlugOf, designMatchesStyle, isHiddenDesignStyle, isPubliclyShownImage } from "@/data/designStudioHidden";

const parseSubcategoryBody = (body: Record<string, unknown>) => ({
  categoryId: String(body?.categoryId ?? "").trim(),
  name: String(body?.name ?? "").trim(),
  slug: createSlug(String(body?.slug ?? body?.name ?? "")),
  description: String(body?.description ?? "").trim(),
  image: String(body?.image ?? "").trim(),
  displayOrder: Number(body?.displayOrder ?? 0) || 0,
  isActive: body?.isActive !== false,
});

export async function GET(req: NextRequest) {
  const listAll = req.nextUrl.searchParams.get("all") === "true";
  const categorySlug = req.nextUrl.searchParams.get("category")?.trim();
  const categoryId = req.nextUrl.searchParams.get("categoryId")?.trim();

  if (listAll) {
    const auth = requireAdmin(req);
    if (!auth.ok) return auth.response;
  }

  if (!isMongoConfigured()) {
    let fallback = getFallbackDesignSubcategories(categorySlug || undefined);
    if (!listAll) fallback = fallback.filter((s) => s.isActive && isPubliclyShownImage(s.image));
    return jsonOk(fallback);
  }

  try {
    await connectMongo();

    let resolvedCategoryId = categoryId;
    if (categorySlug && !resolvedCategoryId) {
      const cat = await DesignCategory.findOne({ slug: categorySlug }).lean();
      resolvedCategoryId = cat?._id?.toString();
    }

    const filter: Record<string, unknown> = listAll ? {} : { isActive: true };
    if (resolvedCategoryId) filter.categoryId = resolvedCategoryId;

    const found = await DesignSubcategory.find(filter)
      .populate("categoryId", "name slug")
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();
    // Styles the boutique does not offer (a hidden category, or a clearly hand-embroidery style) are never public (they stay in the database and in Admin).
    // Approved-only preview mode: styles without an approved picture stay in the database and in Admin but are not public yet.
    const subcategories = listAll
      ? found
      : found.filter((s) => !isHiddenDesignStyle(categorySlugOf(s.categoryId), s.slug) && isPubliclyShownImage(s.image));

    const formatted = await Promise.all(
      subcategories.map(async (sub) => {
        const designFilter = { subcategoryId: sub._id, ...(listAll ? {} : { activeStatus: true }) };
        // In the approved-only preview only designs that truly are this style are public (see the designs route), so count those.
        const designCount =
          !listAll && approvedOnlyMode()
            ? (await Design.find(designFilter).select("title").lean()).filter((d) => designMatchesStyle(d.title, sub.name)).length
            : await Design.countDocuments(designFilter);
        return formatDesignSubcategory(sub, { designCount });
      }),
    );

    if (!listAll && formatted.length === 0 && categorySlug && !approvedOnlyMode()) {
      return jsonOk(getFallbackDesignSubcategories(categorySlug).filter((s) => s.isActive));
    }

    return jsonOk(formatted);
  } catch (error) {
    console.error("[API /design-studio/subcategories GET]", error);
    let fallback = getFallbackDesignSubcategories(categorySlug || undefined);
    if (!listAll) fallback = fallback.filter((s) => s.isActive && isPubliclyShownImage(s.image));
    return jsonOk(fallback);
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;
  if (!isMongoConfigured()) return jsonError("MongoDB is not configured.", 503);

  try {
    await connectMongo();
    const body = await req.json();
    const payload = parseSubcategoryBody(body);
    if (!payload.categoryId) return jsonError("Category is required", 400);
    if (!payload.name) return jsonError("Subcategory name is required", 400);

    const subcategory = await DesignSubcategory.create(payload);
    await subcategory.populate("categoryId", "name slug");
    return jsonMessage("Subcategory created", formatDesignSubcategory(subcategory), { status: 201 });
  } catch (error) {
    console.error("[API /design-studio/subcategories POST]", error);
    return jsonError(error instanceof Error ? error.message : "Failed to create subcategory");
  }
}

export async function PUT(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;
  if (!isMongoConfigured()) return jsonError("MongoDB is not configured.", 503);

  try {
    await connectMongo();
    const body = await req.json();
    const id = String(body?.id ?? "").trim();
    if (!id) return jsonError("Subcategory id is required", 400);

    const payload = parseSubcategoryBody(body);
    if (!payload.categoryId) return jsonError("Category is required", 400);
    if (!payload.name) return jsonError("Subcategory name is required", 400);

    const subcategory = await DesignSubcategory.findByIdAndUpdate(id, payload, {
      new: true,
      runValidators: true,
    }).populate("categoryId", "name slug");
    if (!subcategory) return jsonError("Subcategory not found", 404);
    return jsonMessage("Subcategory updated", formatDesignSubcategory(subcategory));
  } catch (error) {
    console.error("[API /design-studio/subcategories PUT]", error);
    return jsonError(error instanceof Error ? error.message : "Failed to update subcategory");
  }
}

export async function DELETE(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;
  if (!isMongoConfigured()) return jsonError("MongoDB is not configured.", 503);

  try {
    await connectMongo();
    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id) return jsonError("Subcategory id is required", 400);

    const subcategory = await DesignSubcategory.findByIdAndDelete(id);
    if (!subcategory) return jsonError("Subcategory not found", 404);

    await Design.deleteMany({ subcategoryId: id });
    return jsonMessage("Subcategory deleted", formatDesignSubcategory(subcategory));
  } catch (error) {
    console.error("[API /design-studio/subcategories DELETE]", error);
    return jsonError(error instanceof Error ? error.message : "Failed to delete subcategory");
  }
}
