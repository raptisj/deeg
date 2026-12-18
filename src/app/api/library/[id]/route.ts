import { changeLibraryStatus, removeDiscovery } from "@/server/services/discovery";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: RouteContext<"/api/library/[id]">) {
  return changeLibraryStatus(request, (await context.params).id);
}

export async function DELETE(request: Request, context: RouteContext<"/api/library/[id]">) {
  return removeDiscovery(request, "library", (await context.params).id);
}
