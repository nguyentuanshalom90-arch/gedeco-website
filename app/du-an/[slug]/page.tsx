import { notFound, permanentRedirect } from "next/navigation";
import { redirectDestination } from "@/lib/url-redirects";

export const dynamic = "force-dynamic";

export default async function LegacyProjectDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const destination = await redirectDestination(`/du-an/${slug}`);
  if (destination) permanentRedirect(destination);
  notFound();
}
