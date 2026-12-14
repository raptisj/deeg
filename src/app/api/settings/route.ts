import { aiRoute } from "@/server/ai/http";

export const GET = (req: Request) => aiRoute(req, (ai) => ai.settings());
export const PATCH = (req: Request) => aiRoute(req, (ai, data) => ai.configure(data));
