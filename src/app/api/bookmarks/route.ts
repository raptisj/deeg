import { createBookmark, listDiscovery } from "@/server/services/discovery";

export const runtime = "nodejs";
export const GET = (request: Request) => listDiscovery(request, "bookmarks");
export const POST = createBookmark;
