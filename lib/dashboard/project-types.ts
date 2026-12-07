export type ProjectInput = { id: string | null; title: string; slug: string; excerpt: string; content: string; imageUrl: string; imageAlt: string; imageCaption: string; status: "DRAFT" | "SCHEDULED" | "PUBLISHED"; isFeatured: boolean; sortOrder: number; };
export type ProjectListItem = ProjectInput & { id: string; createdAt: string; updatedAt: string; publishedAt: string | null };
