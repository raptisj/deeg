import { removeDiscovery } from "@/server/services/discovery";

export const runtime = "nodejs";

export async function DELETE(request: Request, context: RouteContext<"/api/bookmarks/[id]">) {
  return removeDiscovery(request, "bookmarks", (await context.params).id);
}
