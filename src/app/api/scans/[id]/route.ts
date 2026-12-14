import { scanRoute } from "@/server/scanner/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: RouteContext<"/api/scans/[id]">) {
  return scanRoute(request, "read", (await context.params).id);
}
