import { aiRoute } from "@/server/ai/http";

export const POST = (req: Request) => aiRoute(req, (ai, data) => ai.save(data));
