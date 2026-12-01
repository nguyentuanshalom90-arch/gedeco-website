import { prisma } from "@/lib/prisma";
import { requireDashboardSession } from "@/lib/dashboard/auth";
import { revalidatePath } from "next/cache";
import { validateManagedMediaUrl } from "@/lib/dashboard/media-url";
import { contentPageScope } from "@/lib/dashboard/cms-scope";

const englishRoute: Record<string, string> = {
  "/": "/en",
  "/gioi-thieu": "/en/about",
  "/tin-tuc": "/en/news",
  "/san-pham": "/en/products",
  "/lien-he": "/en/contact",
};

export async function POST(request: Request) {
  try {
    await requireDashboardSession();
  } catch {
    return Response.json({ error: "Chưa đăng nhập quản trị." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { pageKey, changes } = body as {
      pageKey: string;
      changes: Array<{
        id: string;
        value?: string;
        imageUrl?: string;
        altText?: string;
        imageCaption?: string;
      }>;
    };

    if (!Array.isArray(changes) || changes.length === 0) {
      return Response.json({ error: "Không có thay đổi nào để lưu." }, { status: 400 });
    }
    if (typeof pageKey !== "string" || !pageKey.trim() || changes.length > 300 ||
      changes.some(change => !change || typeof change.id !== "string" || !change.id) ||
      new Set(changes.map(change => change.id)).size !== changes.length) {
      return Response.json({ error: "Danh sách thay đổi không hợp lệ hoặc vượt quá 300 trường." }, { status: 400 });
    }

    const page = await prisma.siteContentPage.findUnique({
      where: { pageKey },
      select: { route: true },
    });
    if (!page) return Response.json({ error: "Page không tồn tại." }, { status: 404 });

    let savedCount = 0;
    await prisma.$transaction(async (tx) => {
      for (const change of changes) {
        const data: Record<string, unknown> = {};
        if (typeof change.value === "string") data.value = change.value;
        if (typeof change.imageUrl === "string") data.imageUrl = validateManagedMediaUrl(change.imageUrl, "Ảnh nội dung") || "";
        if (typeof change.altText === "string") data.altText = change.altText;
        if (typeof change.imageCaption === "string") data.imageCaption = change.imageCaption;
        if (Object.keys(data).length > 0) {
          const result = await tx.siteDynamicContent.updateMany({ where: { id: change.id, ...contentPageScope(pageKey), isVisible: true }, data });
          if (result.count !== 1) throw new Error("Một trường đã bị xóa, ẩn hoặc không thuộc page. Chưa lưu thay đổi nào; hãy tải lại để kiểm tra.");
          savedCount += result.count;
        } else throw new Error("Trường không có nội dung hợp lệ để lưu.");
      }
    });

    if (savedCount === 0) {
      return Response.json({ error: "Không tìm thấy field hợp lệ của page để lưu." }, { status: 400 });
    }

    if (page?.route) {
      revalidatePath("/", "layout");
      revalidatePath(page.route);
      if (englishRoute[page.route]) {
        revalidatePath(englishRoute[page.route]);
      }
    }

    return Response.json({ ok: true, savedCount }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Lỗi lưu nội dung.";
    return Response.json({ error: message }, { status: 500 });
  }
}
