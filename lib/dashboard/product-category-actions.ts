"use server";

import { prisma } from "@/lib/prisma";
import { recordPermanentRedirect } from "@/lib/url-redirects";
import { revalidatePath } from "next/cache";
import { requireDashboardSession } from "./auth";
import { validateOfficialCanonical } from "./canonical-url";
import { validateManagedMediaUrl } from "./media-url";
import type { ProductCategoryInput, ProductCategoryListItem } from "./product-category-types";
import { translateAutomatically } from "@/lib/translation-service";

function slugify(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
}

function toItem(row: any): ProductCategoryListItem {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    nameEn: row.nameEn,
    slugEn: row.slugEn,
    descriptionEn: row.descriptionEn,
    imageUrl: row.imageUrl,
    imageAlt: row.imageAlt,
    imageCaption: row.imageCaption,
    imageAltEn: row.imageAltEn,
    imageCaptionEn: row.imageCaptionEn,
    metaTitle: row.metaTitle ?? "",
    metaDescription: row.metaDescription ?? "",
    metaTitleEn: row.metaTitleEn ?? "",
    metaDescriptionEn: row.metaDescriptionEn ?? "",
    canonicalUrl: row.canonicalUrl ?? "",
    canonicalUrlEn: row.canonicalUrlEn ?? "",
    robotsIndex: row.robotsIndex,
    robotsFollow: row.robotsFollow,
    isPublished: row.isPublished,
    sortOrder: row.sortOrder,
    productCount: row._count?.products ?? 0,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listProductCategories(): Promise<ProductCategoryListItem[]> {
  await requireDashboardSession();
  const rows = await prisma.productCategory.findMany({ include: { _count: { select: { products: true } } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return rows.map(toItem);
}

export async function saveProductCategory(input: ProductCategoryInput) {
  await requireDashboardSession();
  const name = input.name.trim();
  const slug = slugify(input.slug || name);
  if (!name || !slug) throw new Error("Danh mục cần đủ tên và slug tiếng Việt.");
  if (input.imageUrl.trim() && !input.imageAlt.trim()) throw new Error("Ảnh danh mục phải có alt text tiếng Việt.");
  if (input.metaTitle.length > 65 || input.metaDescription.length > 160) throw new Error("SEO metadata tiếng Việt vượt quá giới hạn.");
  const [nameEn, descriptionEn, imageAltEn, imageCaptionEn, metaTitleEn, metaDescriptionEn] = await Promise.all([
    translateAutomatically(name),
    translateAutomatically(input.description.trim()),
    translateAutomatically(input.imageAlt.trim()),
    translateAutomatically(input.imageCaption.trim()),
    translateAutomatically((input.metaTitle || name).trim()),
    translateAutomatically((input.metaDescription || input.description || name).trim()),
  ]);
  const slugEn = slugify(nameEn);
  if (!nameEn || !slugEn) throw new Error("Không thể sinh bản dịch English cho danh mục.");
  if (metaTitleEn.length > 65 || metaDescriptionEn.length > 160) throw new Error("SEO metadata English vượt quá giới hạn.");
  const duplicate = await prisma.productCategory.findFirst({ where: { OR: [{ slug }, { slugEn }], ...(input.id ? { NOT: { id: input.id } } : {}) }, select: { id: true } });
  if (duplicate) throw new Error("Slug danh mục đã tồn tại.");
  const data = {
    name, slug, nameEn, slugEn,
    description: input.description.trim(), descriptionEn,
    imageUrl: validateManagedMediaUrl(input.imageUrl, "Ảnh danh mục") || "", imageAlt: input.imageAlt.trim(), imageCaption: input.imageCaption.trim(), imageAltEn, imageCaptionEn,
    metaTitle: input.metaTitle.trim() || null, metaDescription: input.metaDescription.trim() || null,
    metaTitleEn: metaTitleEn || null, metaDescriptionEn: metaDescriptionEn || null,
    canonicalUrl: validateOfficialCanonical(input.canonicalUrl, { fieldLabel: "Canonical VI", pathPrefix: "/san-pham/" }),
    canonicalUrlEn: validateOfficialCanonical(input.canonicalUrlEn, { fieldLabel: "Canonical EN", pathPrefix: "/en/products/" }),
    robotsIndex: input.robotsIndex, robotsFollow: input.robotsFollow, isPublished: input.isPublished,
    sortOrder: Number.isFinite(input.sortOrder) ? input.sortOrder : 0,
  };
  const row = await prisma.$transaction(async (tx) => {
    const previous = input.id ? await tx.productCategory.findUnique({ where: { id: input.id }, include: { products: { select: { id: true, slug: true } } } }) : null;
    const saved = input.id
      ? await tx.productCategory.update({ where: { id: input.id }, data, include: { _count: { select: { products: true } } } })
      : await tx.productCategory.create({ data, include: { _count: { select: { products: true } } } });
    if (previous && (previous.slug !== saved.slug || previous.slugEn !== saved.slugEn)) {
      await recordPermanentRedirect(tx, `/san-pham/${previous.slug}`, `/san-pham/${saved.slug}`);
      await recordPermanentRedirect(tx, `/en/products/${previous.slugEn}`, `/en/products/${saved.slugEn}`);
      const translations = await tx.translationEntry.findMany({ where: { entityType: "PRODUCT", locale: "en", status: "TRANSLATED", entityId: { in: previous.products.map((product) => product.id) } }, select: { entityId: true, slug: true } });
      const englishById = new Map(translations.map((entry) => [entry.entityId, entry.slug]));
      for (const product of previous.products) {
        await recordPermanentRedirect(tx, `/san-pham/${previous.slug}/${product.slug}`, `/san-pham/${saved.slug}/${product.slug}`);
        const englishSlug = englishById.get(product.id);
        if (englishSlug) await recordPermanentRedirect(tx, `/en/products/${previous.slugEn}/${englishSlug}`, `/en/products/${saved.slugEn}/${englishSlug}`);
      }
    }
    return saved;
  });
  for (const path of ["/san-pham", "/en/products", `/san-pham/${row.slug}`, `/en/products/${row.slugEn}`, "/sitemap.xml"]) revalidatePath(path);
  return { ok: true as const, category: toItem(row) };
}

export async function deleteProductCategory(id: string) {
  await requireDashboardSession();
  const category = await prisma.productCategory.findUnique({ where: { id }, include: { _count: { select: { products: true } } } });
  if (!category) return { ok: true as const };
  if (category._count.products > 0) throw new Error(`Không thể xóa: danh mục còn ${category._count.products} sản phẩm. Hãy chuyển sản phẩm sang danh mục khác trước.`);
  await prisma.$transaction(async (tx) => {
    const vi = `/san-pham/${category.slug}`;
    const en = `/en/products/${category.slugEn}`;
    await tx.urlRedirect.deleteMany({ where: { OR: [{ sourcePath: vi }, { destinationPath: vi }, { sourcePath: en }, { destinationPath: en }] } });
    await tx.productCategory.delete({ where: { id } });
  });
  for (const path of ["/san-pham", "/en/products", `/san-pham/${category.slug}`, `/en/products/${category.slugEn}`, "/sitemap.xml"]) revalidatePath(path);
  return { ok: true as const };
}
