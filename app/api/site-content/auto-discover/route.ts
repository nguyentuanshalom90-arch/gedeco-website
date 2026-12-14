import { prisma } from "@/lib/prisma";
import { requireDashboardSession } from "@/lib/dashboard/auth";
import { cmsAutoFieldKey } from "@/lib/dashboard/cms-auto";
import { validateManagedMediaUrl } from "@/lib/dashboard/media-url";
import { discoveredPageKey, sharedContentPageKey } from "@/lib/dashboard/cms-scope";
import { syncSiteContentTranslation } from "@/lib/translation-service";

export async function POST(request: Request) {
  try {
    await requireDashboardSession();
  } catch {
    return Response.json({ error: "Chưa đăng nhập quản trị." }, { status: 401 });
  }

  try {
    const body = await request.json() as { pageKey?: string; items?: Array<{ selector?: string; value?: string; imageUrl?: string; altText?: string; area?: string }> };
    const pageKey = body.pageKey?.trim();
    const items = Array.isArray(body.items) ? body.items : [];
    if (!pageKey || !items.length) return Response.json({ error: "Thiếu page hoặc nội dung tự nhận diện." }, { status: 400 });
    if (items.length > 300) return Response.json({ error: "Mỗi lô chỉ nhận tối đa 300 trường." }, { status: 400 });
    const page = await prisma.siteContentPage.findUnique({ where: { pageKey }, select: { pageKey: true } });
    if (!page) return Response.json({ error: "Page không tồn tại." }, { status: 404 });

    const seen = new Set<string>();
    let created = 0;
    let sharedPageReady = false;
    for (const item of items) {
      const selector = item.selector?.trim();
      const value = item.value?.trim();
      const imageUrl = item.imageUrl ? validateManagedMediaUrl(item.imageUrl, "Ảnh tự nhận diện") : null;
      if (!selector || !value || value.length > 5000 || seen.has(selector)) continue;
      seen.add(selector);
      const targetPageKey = discoveredPageKey(pageKey, item.area);
      if (targetPageKey === sharedContentPageKey && !sharedPageReady) {
        await prisma.siteContentPage.upsert({ where: { pageKey: sharedContentPageKey }, update: {}, create: { pageKey: sharedContentPageKey, name: "Nội dung dùng chung", route: "/", robotsIndex: false, robotsFollow: false } });
        sharedPageReady = true;
      }
      const fieldKey = cmsAutoFieldKey(selector);
      const result = await prisma.siteDynamicContent.upsert({
        where: { kind_pageKey_sectionKey_fieldKey: { kind: "DYNAMIC", pageKey: targetPageKey, sectionKey: "__auto", fieldKey } },
        update: { autoSelector: selector, autoSourceValue: value },
        create: { kind: "DYNAMIC", pageKey: targetPageKey, sectionKey: "__auto", fieldKey, label: `Tự nhận diện: ${value.slice(0, 80)}`, value, autoSelector: selector, autoSourceValue: value, contentType: imageUrl ? "IMAGE" : "TEXT", imageUrl: imageUrl || "", altText: item.altText || "", textStyle: null, sortOrder: 9000 },
      });
      const pageData = await prisma.siteContentPage.findUnique({ where: { pageKey: targetPageKey }, select: { h1: true, metaTitle: true, metaDescription: true } });
      await syncSiteContentTranslation({ id: result.id, label: result.label, value: result.value, altText: result.altText || "", imageCaption: result.imageCaption || "", h1: pageData?.h1 || "", metaTitle: pageData?.metaTitle || "", metaDescription: pageData?.metaDescription || "", updatedAt: result.updatedAt });
      if (result.createdAt.getTime() === result.updatedAt.getTime()) created += 1;
    }
    return Response.json({ ok: true, created });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Không thể nhận diện nội dung tĩnh." }, { status: 500 });
  }
}
