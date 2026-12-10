import { prisma } from "@/lib/prisma";
import { requireDashboardSession } from "@/lib/dashboard/auth";
import { revalidatePath } from "next/cache";
import { validateManagedMediaUrl } from "@/lib/dashboard/media-url";
import { contentPageScope } from "@/lib/dashboard/cms-scope";
import { syncSiteContentTranslation } from "@/lib/translation-service";

const TEXT_STYLE_KEYS = ["fontFamily", "fontSize", "color", "fontWeight", "fontStyle", "textDecoration", "textAlign", "lineHeight"] as const;
const TEXT_STYLE_VALUES: Record<string, RegExp> = {
  fontFamily: /^(Arial|Times New Roman|Roboto|Helvetica|Montserrat|Open Sans|Noto Sans|Be Vietnam Pro|Tahoma|Verdana)$/,
  fontSize: /^(12|14|15|16|18|20|24|28|32|36|40|42|48|56|64)px$/,
  color: /^#[0-9a-f]{6}$/i,
  fontWeight: /^(400|700)$/,
  fontStyle: /^(normal|italic)$/,
  textDecoration: /^(none|underline)$/,
  textAlign: /^(left|center|right)$/,
  lineHeight: /^(normal|0\.8|0\.9|1|1\.1|1\.15|1\.2|1\.25|1\.3|1\.4|1\.5|1\.6|1\.75|2|2\.25|2\.5|3)$/,
};

function normalizeTextStyle(value: unknown) {
  if (value == null || value === "") return null;
  if (typeof value !== "string") throw new Error("Thuộc tính text không hợp lệ.");
  const parsed = JSON.parse(value) as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const key of TEXT_STYLE_KEYS) {
    if (parsed[key] === undefined) continue;
    if (typeof parsed[key] !== "string" || !TEXT_STYLE_VALUES[key].test(parsed[key])) throw new Error("Giá trị thuộc tính text không hợp lệ.");
    result[key] = parsed[key];
  }
  return JSON.stringify(result);
}

const englishRoute: Record<string, string> = {
  "/": "/en",
  "/gioi-thieu": "/en/about",
  "/tin-tuc": "/en/news",
  "/san-pham": "/en/products",
  "/lien-he": "/en/contact",
  "/chinh-sach-hang-chinh-hang": "/en/authentic-product-policy",
  "/huong-dan-mua-hang": "/en/how-to-order",
  "/giao-hang-va-thanh-toan": "/en/shipping-and-payment",
  "/doi-tra-va-bao-hanh": "/en/returns-and-warranty",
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
        textStyle?: string;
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
        if (change.textStyle !== undefined) data.textStyle = normalizeTextStyle(change.textStyle);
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

    // Inline editing is the main path used by the page editor. Keep its
    // translation behaviour identical to the full CMS form: a Vietnamese
    // value/style change must refresh the English rich payload as well.
    const changedIds = changes.map((change) => change.id);
    const changedRows = await prisma.siteDynamicContent.findMany({
      where: { id: { in: changedIds }, ...contentPageScope(pageKey), isVisible: true },
      include: { page: true },
    });
    await Promise.all(changedRows.map((row) => syncSiteContentTranslation({
      id: row.id,
      label: row.label,
      value: row.value,
      altText: row.altText ?? "",
      imageCaption: row.imageCaption ?? "",
      h1: row.page.h1 ?? "",
      metaTitle: row.page.metaTitle ?? "",
      metaDescription: row.page.metaDescription ?? "",
      updatedAt: row.updatedAt,
    })));

    if (page?.route) {
      revalidatePath("/", "layout");
      revalidatePath(page.route);
      const translatedRoute = englishRoute[page.route];
      if (translatedRoute) revalidatePath(translatedRoute);
    }

    return Response.json({ ok: true, savedCount }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Lỗi lưu nội dung.";
    return Response.json({ error: message }, { status: 500 });
  }
}
