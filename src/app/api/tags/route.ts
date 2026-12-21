import { getDb } from "@/db";
import { accountRoute } from "@/server/ai/http";
import { tagSuggestions } from "@/server/repositories/vocabulary";

export function GET(request: Request) {
  return accountRoute(request, () => tagSuggestions(getDb(), new URL(request.url).searchParams));
}
