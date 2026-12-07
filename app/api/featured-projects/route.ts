import { NextResponse } from "next/server";
import { listFeaturedProjects } from "@/lib/projects";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const language = new URL(request.url).searchParams.get("lang") === "en" ? "en" : "vi";
  return NextResponse.json({ items: await listFeaturedProjects(language) });
}
