import { listDiscovery } from "@/server/services/discovery";
import { scanRoute } from "@/server/scanner/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return scanRoute(request, "start");
}

export const GET = (request: Request) => listDiscovery(request, "scans");
