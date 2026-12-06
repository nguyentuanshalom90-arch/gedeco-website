"use server";

import { prisma } from "@/lib/prisma";
import type { CategoryInput, CategoryListItem } from "./category-types";
import { requireDashboardSession } from "./auth";
import { validateOfficialCanonical } from "./canonical-url";
import { DashboardValidationError, dashboardActionError } from "./action-errors";
import { translateAutomatically } from "@/lib/translation-service";

function slugify(value: string) {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return slug || `danh-muc-${Date.now()}`;
}

type CategoryRow = Awaited<
  ReturnType<typeof prisma.newsCategory.findMany>
>[number] & { _count?: { articles: number } };
function toItem(row: CategoryRow): CategoryListItem {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? "",
    nameEn: row.nameEn ?? "",
    slugEn: row.slugEn ?? "",
    descriptionEn: row.descriptionEn ?? "",
    metaTitle: row.metaTitle ?? "",
    metaDescription: row.metaDescription ?? "",
    metaTitleEn: row.metaTitleEn ?? "",
    metaDescriptionEn: row.metaDescriptionEn ?? "",
    canonicalUrl: row.canonicalUrl ?? "",
    canonicalUrlEn: row.canonicalUrlEn ?? "",
    robotsIndex: row.robotsIndex,
    robotsFollow: row.robotsFollow,
    sortOrder: row.sortOrder,
    articleCount: row._count?.articles ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listCategories(): Promise<CategoryListItem[]> {
  await requireDashboardSession();
  const rows = await prisma.newsCategory.findMany({
    include: { _count: { select: { articles: true } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.map(toItem);
}

export async function saveCategory(
  input: CategoryInput,
): Promise<{ ok: true; category: CategoryListItem } | { ok: false; error: string }> {
  await requireDashboardSession();
  try {
    const name = input.name.trim();
    if (!name) throw new DashboardValidationError("Tên danh mục không được để trống.");
    const slug = slugify(input.slug || name);
    const [nameEn, descriptionEn, metaTitleEn, metaDescriptionEn] = await Promise.all([
      translateAutomatically(name),
      translateAutomatically(input.description.trim()),
      translateAutomatically((input.metaTitle || name).trim()),
      translateAutomatically((input.metaDescription || input.description || name).trim()),
    ]);
    const slugEn = nameEn.trim() ? slugify(nameEn) : null;
    if (!slugEn) throw new DashboardValidationError("Không thể sinh bản dịch English cho danh mục.");
    const duplicate = await prisma.newsCategory.findFirst({
      where: {
        OR: [{ slug }, ...(slugEn ? [{ slugEn }] : [])],
        ...(input.id ? { NOT: { id: input.id } } : {}),
      },
    });
    if (duplicate) throw new DashboardValidationError("Đường dẫn danh mục đã tồn tại.");
    const data = {
      name,
      slug,
      description: input.description.trim() || null,
      nameEn,
      slugEn,
      descriptionEn: descriptionEn || null,
      metaTitle: input.metaTitle.trim() || null,
      metaDescription: input.metaDescription.trim() || null,
      metaTitleEn: metaTitleEn || null,
      metaDescriptionEn: metaDescriptionEn || null,
      canonicalUrl: validateOfficialCanonical(input.canonicalUrl, { fieldLabel: "Canonical danh mục tiếng Việt", pathPrefix: "/tin-tuc/danh-muc/" }),
      canonicalUrlEn: validateOfficialCanonical(input.canonicalUrlEn, { fieldLabel: "Canonical danh mục English", pathPrefix: "/en/news/category/" }),
      robotsIndex: input.robotsIndex,
      robotsFollow: input.robotsFollow,
      sortOrder: Number.isFinite(input.sortOrder) ? input.sortOrder : 0,
    };
    const row = input.id
      ? await prisma.newsCategory.update({ where: { id: input.id }, data, include: { _count: { select: { articles: true } } } })
      : await prisma.newsCategory.create({ data, include: { _count: { select: { articles: true } } } });
    return { ok: true, category: toItem(row) };
  } catch (error) {
    return { ok: false, error: dashboardActionError(error, "Không thể lưu danh mục. Vui lòng kiểm tra dữ liệu và thử lại.") };
  }
}

export async function deleteCategory(id: string): Promise<{ ok: true }> {
  await requireDashboardSession();
  await prisma.newsCategory.delete({ where: { id } });
  return { ok: true };
}
