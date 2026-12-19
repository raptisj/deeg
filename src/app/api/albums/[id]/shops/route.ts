import { listAlbumShops } from "@/server/services/discovery";

export async function GET(request: Request, context: RouteContext<"/api/albums/[id]/shops">) {
  return listAlbumShops(request, (await context.params).id);
}
