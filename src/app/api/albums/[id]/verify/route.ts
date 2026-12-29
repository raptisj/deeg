import { getDb } from "@/db";
import { accountRoute } from "@/server/ai/http";
import { checkProvisional } from "@/server/services/provisional";

export function POST(request: Request, context: RouteContext<"/api/albums/[id]/verify">) {
  return accountRoute(request, async (owner, input) =>
    checkProvisional(getDb(), owner, (await context.params).id, input));
}
