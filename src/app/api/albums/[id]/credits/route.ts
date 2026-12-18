import { z } from "zod";
import { getDb } from "@/db";
import { AIError } from "@/server/ai/errors";
import { accountRoute } from "@/server/ai/http";
import { refreshCredits } from "@/server/services/credits";

export function POST(request: Request, context: RouteContext<"/api/albums/[id]/credits">) {
  return accountRoute(request, async (owner, input) => {
    const id = z.uuid().safeParse((await context.params).id).data;
    if (!id || new URL(request.url).search || !z.strictObject({}).safeParse(input).success) {
      throw new AIError("INVALID_INPUT");
    }
    return refreshCredits(getDb(), owner, id);
  }, 128);
}
