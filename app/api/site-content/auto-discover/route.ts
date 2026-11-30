import { prisma } from "@/lib/prisma";
import { requireDashboardSession } from "@/lib/dashboard/auth";
import { cmsAutoFieldKey } from "@/lib/dashboard/cms-auto";

export async function POST(request: Request) {
  try {
    await requireDashboardSession();
  } catch {
    return Response.json({ error: "Chưa đăng nhập quản trị." }, { status: 401 });
  }

  try {
    const body = await request.json() as { pageKey?: string; items?: Array<{ selector?: string; value?: string }> };
    const pageKey = body.pageKey?.trim();
    const items = Array.isArray(body.items) ? body.items : [];
    if (!pageKey || !items.length) return Response.json({ error: "Thiếu page hoặc nội dung tự nhận diện." }, { status: 400 });
    const page = await prisma.siteContentPage.findUnique({ where: { pageKey }, select: { pageKey: true } });
    if (!page) return Response.json({ error: "Page không tồn tại." }, { status: 404 });

    const seen = new Set<string>();
    let created = 0;
    for (const item of items.slice(0, 300)) {
      const selector = item.selector?.trim();
      const value = item.value?.trim();
      if (!selector || !value || value.length > 5000 || seen.has(selector)) continue;
      seen.add(selector);
      const fieldKey = cmsAutoFieldKey(selector);
      const result = await prisma.siteDynamicContent.upsert({
        where: { kind_pageKey_sectionKey_fieldKey: { kind: "DYNAMIC", pageKey, sectionKey: "__auto", fieldKey } },
        update: { autoSelector: selector, autoSourceValue: value },
        create: { kind: "DYNAMIC", pageKey, sectionKey: "__auto", fieldKey, label: `Tự nhận diện: ${value.slice(0, 80)}`, value, autoSelector: selector, autoSourceValue: value, contentType: "TEXT", sortOrder: 9000 },
      });
      if (result.createdAt.getTime() === result.updatedAt.getTime()) created += 1;
    }
    return Response.json({ ok: true, created });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Không thể nhận diện nội dung tĩnh." }, { status: 500 });
  }
}
