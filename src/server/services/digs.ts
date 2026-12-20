import "server-only";
import { getDb } from "../../db";
import { parseDigQuery } from "../../lib/digs";
import { AIError } from "../ai/errors";
import { accountRoute } from "../ai/http";
import { readDigs } from "../repositories/digs";

export function listDigs(request: Request) {
  return accountRoute(request, owner => {
    const query = parseDigQuery(new URL(request.url).searchParams);
    if (!query) throw new AIError("INVALID_INPUT");
    return readDigs(getDb(), owner, query);
  });
}
