import type { NextRequest } from "next/server";
import connectMongo, { isMongoConfigured } from "@/lib/mongodb";
import DesignCategory from "@/models/DesignCategory";
import DesignSubcategory from "@/models/DesignSubcategory";
import Design from "@/models/Design";
import {
  createSlug,
  formatDesignCategory,
  jsonError,
  jsonMessage,
  jsonOk,
} from "@/lib/api/utils";
import { requireAdmin } from "@/lib/auth/guard";
import { getFallbackDesignCategories } from "@/data/designStudioFallback";
import {
  approvedOnlyMode,
  designMatchesStyle,
  isHiddenDesignCategory,
  isHiddenDesignStyle,
  isPubliclyShownImage,
  publicCategoryDescription,
} from "@/data/designStudioHidden";

const parseCategoryBody = (body: Record<string, unknown>) => ({
  name: String(body?.name ?? "").trim(),
  slug: createSlug(String(body?.slug ?? body?.name ?? "")),
  description: String(body?.description ?? "").trim(),
  image: String(body?.image ?? "").trim(),
  displayOrder: Number(body?.displayOrder ?? 0) || 0,
  isActive: body?.isActive !== false,
});

export async function GET(req: NextRequest) {
  const listAll = req.nextUrl.searchParams.get("all") === "true";

  if (listAll) {
    const auth = requireAdmin(req);
    if (!auth.ok) return auth.response;
  }

  if (!isMongoConfigured()) {
    const fallback = getFallbackDesignCategories();
    return jsonOk(listAll ? fallback : fallback.filter((c) => c.isActive && isPubliclyShownImage(c.image)));
  }

  try {
    await connectMongo();
    const filter = listAll ? {} : { isActive: true };
    const found = await DesignCategory.find(filter)
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();
    // Categories the boutique does not offer stay in the database and in Admin, but are never public.
    // (Approved-only preview mode: a category without an approved cover is not public yet either.)
    const categories = listAll ? found : found.filter((c) => !isHiddenDesignCategory(c.slug) && isPubliclyShownImage(c.image));

    const formatted = await Promise.all(
      categories.map(async (cat) => {
        if (listAll) {
          const [subcategoryCount, designCount] = await Promise.all([
            DesignSubcategory.countDocuments({ categoryId: cat._id }),
            Design.countDocuments({ categoryId: cat._id }),
          ]);
          return formatDesignCategory(cat, { subcategoryCount, designCount });
        }
        // Public: count only the styles (and their designs) the boutique offers; hand-embroidery styles are hidden, not deleted.
        const styles = await DesignSubcategory.find({ categoryId: cat._id, isActive: true }).select("slug name image").lean();
        const visible = styles.filter((s) => !isHiddenDesignStyle(cat.slug, s.slug) && isPubliclyShownImage(s.image));
        const visibleIds = visible.map((s) => s._id);
        const designFilter = { categoryId: cat._id, activeStatus: true, subcategoryId: { $in: visibleIds } };
        // Approved-only preview: only designs that truly are their style are public (see the designs route), so count those.
        const designCount = approvedOnlyMode()
          ? (await Design.find(designFilter).select("title subcategoryId").lean()).filter((d) =>
              designMatchesStyle(d.title, visible.find((v) => String(v._id) === String(d.subcategoryId))?.name),
            ).length
          : await Design.countDocuments(designFilter);
        const out = formatDesignCategory(cat, { subcategoryCount: visibleIds.length, designCount });
        return { ...out, description: publicCategoryDescription(cat.slug, out.description) };
      }),
    );

    if (!listAll && formatted.length === 0 && !approvedOnlyMode()) {
      return jsonOk(getFallbackDesignCategories().filter((c) => c.isActive));
    }

    return jsonOk(formatted);
  } catch (error) {
    console.error("[API /design-studio/categories GET]", error);
    const fallback = getFallbackDesignCategories();
    return jsonOk(listAll ? fallback : fallback.filter((c) => c.isActive && isPubliclyShownImage(c.image)));
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;
  if (!isMongoConfigured()) {
    return jsonError("MongoDB is not configured.", 503);
  }

  try {
    await connectMongo();
    const body = await req.json();
    const payload = parseCategoryBody(body);
    if (!payload.name) return jsonError("Category name is required", 400);
    if (!payload.slug) return jsonError("Category slug is required", 400);

    const category = await DesignCategory.create(payload);
    return jsonMessage("Category created", formatDesignCategory(category), { status: 201 });
  } catch (error) {
    console.error("[API /design-studio/categories POST]", error);
    return jsonError(error instanceof Error ? error.message : "Failed to create category");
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
    if (!id) return jsonError("Category id is required", 400);

    const payload = parseCategoryBody(body);
    if (!payload.name) return jsonError("Category name is required", 400);

    const category = await DesignCategory.findByIdAndUpdate(id, payload, {
      new: true,
      runValidators: true,
    });
    if (!category) return jsonError("Category not found", 404);
    return jsonMessage("Category updated", formatDesignCategory(category));
  } catch (error) {
    console.error("[API /design-studio/categories PUT]", error);
    return jsonError(error instanceof Error ? error.message : "Failed to update category");
  }
}

export async function DELETE(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;
  if (!isMongoConfigured()) return jsonError("MongoDB is not configured.", 503);

  try {
    await connectMongo();
    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id) return jsonError("Category id is required", 400);

    const category = await DesignCategory.findByIdAndDelete(id);
    if (!category) return jsonError("Category not found", 404);

    await Promise.all([
      DesignSubcategory.deleteMany({ categoryId: id }),
      Design.deleteMany({ categoryId: id }),
    ]);

    return jsonMessage("Category deleted", formatDesignCategory(category));
  } catch (error) {
    console.error("[API /design-studio/categories DELETE]", error);
    return jsonError(error instanceof Error ? error.message : "Failed to delete category");
  }
}
