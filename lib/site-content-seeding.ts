import { prisma } from "@/lib/prisma";
import { contentPages, dynamicSeed, staticSeed } from "@/lib/dashboard/site-content-seed";

let seedPromise: Promise<void> | null = null;

export function ensureSiteContentSeeded() {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    await prisma.siteContentPage.createMany({ data: contentPages.map((page) => ({ ...page })), skipDuplicates: true });
    await prisma.siteDynamicContent.createMany({
      data: dynamicSeed.map(([pageKey, sectionKey, fieldKey, label, value, headingLevel, sortOrder, contentType, imageUrl, altText, imageCaption]) => ({
        kind: "DYNAMIC", pageKey, sectionKey, fieldKey, label, value,
        contentType: contentType || "TEXT", headingLevel: headingLevel || null,
        imageUrl: imageUrl || null, altText: altText || null,
        imageCaption: imageCaption || null, sortOrder,
      })),
      skipDuplicates: true,
    });
    await prisma.siteDynamicContent.createMany({
      data: staticSeed.map(([id, pageKey, sectionKey, fieldKey, label, value, contentType, headingLevel, imageUrl, altText, isVisible, sortOrder]) => ({
        id, kind: "STATIC", pageKey, sectionKey, fieldKey, label, value, contentType,
        headingLevel: headingLevel || null, imageUrl: imageUrl || null,
        altText: altText || null, isVisible, sortOrder,
      })),
      skipDuplicates: true,
    });
  })().catch((error) => { seedPromise = null; throw error; });
  return seedPromise;
}
