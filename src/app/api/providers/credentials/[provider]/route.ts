import { aiRoute } from "@/server/ai/http";

export const DELETE = (req: Request, context: RouteContext<"/api/providers/credentials/[provider]">) =>
  aiRoute(req, async (ai) => ai.remove((await context.params).provider));
