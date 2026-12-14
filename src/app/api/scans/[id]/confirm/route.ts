import { scanRoute } from "@/server/scanner/http";

export const runtime = "nodejs";

export async function POST(request: Request, context: RouteContext<"/api/scans/[id]/confirm">) {
  return scanRoute(request, "confirm", (await context.params).id);
}
