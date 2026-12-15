import { getDb } from "@/db";
import { AIError } from "@/server/ai/errors";
import { accountRoute } from "@/server/ai/http";
import { tagSuggestions } from "@/server/repositories/insights";

export function GET(request: Request) {
  return accountRoute(request, async (owner) => {
    if (new URL(request.url).search) throw new AIError("INVALID_INPUT");
    return tagSuggestions(getDb(), owner);
  });
}
