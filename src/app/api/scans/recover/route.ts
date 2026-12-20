import { scanRoute } from "@/server/scanner/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return scanRoute(request, "recover");
}
