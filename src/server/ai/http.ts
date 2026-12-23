import "server-only";
import { randomUUID } from "node:crypto";
import { getAppSession } from "../../lib/auth";
import { getDb } from "../../db";
import { aiService } from "../services/ai";
import { readAIConfig } from "./config";
import { AIError, safeError } from "./errors";

async function body(req: Request, limit: number) {
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json" || !req.body) {
    throw new AIError("INVALID_INPUT");
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) {
        await reader.cancel();
        throw new AIError("INVALID_INPUT");
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new AIError("INVALID_INPUT");
  }
}

export async function accountRoute(request: Request, action: (
  owner: { id: string; email: string }, input: unknown,
) => Promise<unknown>, limit = 8192) {
  const requestId = randomUUID();
  const headers = { "Cache-Control": "private, no-store", "X-Request-Id": requestId };
  try {
    const session = await getAppSession(request.headers);
    const expected = request.headers.get("X-Expected-Account");
    if (!session || (expected !== null && expected !== session.user.id)) throw new AIError("UNAUTHORIZED");
    if (request.method !== "GET" && request.headers.get("origin") !== process.env.BETTER_AUTH_URL) {
      throw new AIError("ORIGIN");
    }
    const input = ["PATCH", "POST"].includes(request.method) ? await body(request, limit) : undefined;
    const data = await action({ id: session.user.id, email: session.user.email }, input);
    if (data instanceof Response) {
      for (const [key, value] of Object.entries(headers)) data.headers.set(key, value);
      return data;
    }
    return data === undefined ? new Response(null, { status: 204, headers }) : Response.json(data, { headers });
  } catch (e) {
    const { code, message, retryable, status } = safeError(e);
    return Response.json({ error: { code, message, retryable }, requestId }, { status, headers });
  }
}

export function aiRoute(request: Request, action: (
  service: ReturnType<typeof aiService>, input: unknown,
) => Promise<unknown>) {
  return accountRoute(request, (owner, input) =>
    action(aiService(getDb(), owner, readAIConfig(process.env)), input));
}
