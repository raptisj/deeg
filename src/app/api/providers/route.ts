import { aiRoute } from "@/server/ai/http";

export const GET = (req: Request) => aiRoute(req, (ai) => ai.providers());
