import { z } from "zod";
import { getDb } from "@/db";
import { readAIConfig } from "@/server/ai/config";
import { AIError } from "@/server/ai/errors";
import { accountRoute } from "@/server/ai/http";
import { albumService } from "@/server/services/albums";

export const runtime = "nodejs";

export function POST(request: Request, context: RouteContext<"/api/albums/[id]/insights">) {
  return accountRoute(request, async (owner, input) => {
    const id = z.uuid().safeParse((await context.params).id).data;
    const key = z.union([z.literal("automatic"), z.uuid()]).safeParse(request.headers.get("Idempotency-Key")).data;
    const options = z.strictObject({ refreshRevision: z.uuid().optional() }).safeParse(input).data;
    if (!id || !key || new URL(request.url).search || !options) {
      throw new AIError("INVALID_INPUT");
    }
    return albumService(getDb(), owner, readAIConfig(process.env)).generate(id, key, options.refreshRevision);
  });
}

export function PATCH(request: Request, context: RouteContext<"/api/albums/[id]/insights">) {
  return accountRoute(request, async (owner, input) => {
    if (new URL(request.url).search) throw new AIError("INVALID_INPUT");
    return albumService(getDb(), owner, readAIConfig(process.env)).edit((await context.params).id, input);
  }, 32768);
}
