import { z } from "zod";
import { getDb } from "@/db";
import { readAIConfig } from "@/server/ai/config";
import { AIError } from "@/server/ai/errors";
import { accountRoute } from "@/server/ai/http";
import { albumService } from "@/server/services/albums";

export const runtime = "nodejs";

export function GET(request: Request, context: RouteContext<"/api/albums/[id]">) {
  return accountRoute(request, async (owner) => {
    const id = z.uuid().safeParse((await context.params).id).data;
    if (!id || new URL(request.url).search) throw new AIError("INVALID_INPUT");
    const result = await albumService(getDb(), owner, readAIConfig(process.env)).read(id);
    if (!result) throw new AIError("NOT_FOUND");
    return result;
  });
}
