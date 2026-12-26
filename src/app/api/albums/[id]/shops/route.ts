import { assignAlbumShop, listAlbumShops } from "@/server/services/discovery";

export async function POST(request: Request, context: RouteContext<"/api/albums/[id]/shops">) {
  return assignAlbumShop(request, (await context.params).id);
}

export async function GET(request: Request, context: RouteContext<"/api/albums/[id]/shops">) {
  return listAlbumShops(request, (await context.params).id);
}
