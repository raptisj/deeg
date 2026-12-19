import { changeScanShop, removeDiscovery } from "@/server/services/discovery";
import { scanRoute } from "@/server/scanner/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: RouteContext<"/api/scans/[id]">) {
  return scanRoute(request, "read", (await context.params).id);
}

export async function PATCH(request: Request, context: RouteContext<"/api/scans/[id]">) {
  return changeScanShop(request, (await context.params).id);
}

export async function DELETE(request: Request, context: RouteContext<"/api/scans/[id]">) {
  return removeDiscovery(request, "scans", (await context.params).id);
}
