import { scanRoute } from "@/server/scanner/http";

export const runtime = "nodejs";

export async function POST(request: Request, context: RouteContext<"/api/scans/[id]/retry">) {
  return scanRoute(request, "retry", (await context.params).id);
}
