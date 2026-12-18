import { createLibraryItem, listDiscovery } from "@/server/services/discovery";

export const runtime = "nodejs";
export const GET = (request: Request) => listDiscovery(request, "library");
export const POST = createLibraryItem;
