import { listShopScans } from "@/server/services/discovery";

export async function GET(request: Request, context: RouteContext<"/api/shops/[id]/scans">) {
  return listShopScans(request, (await context.params).id);
}
