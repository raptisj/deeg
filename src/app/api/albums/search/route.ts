import { randomUUID } from "node:crypto";
import { getAuth } from "@/lib/auth";
import { MetadataError } from "@/server/metadata/contracts";
import { getMetadata } from "@/server/services/metadata";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const requestId = randomUUID();
  const headers = { "Cache-Control": "private, no-store", "X-Request-Id": requestId };
  try {
    const session = await getAuth().api.getSession({ headers: request.headers });
    if (!session?.user.emailVerified) throw new MetadataError("UNAUTHORIZED");
    const params = new URL(request.url).searchParams;
    if (new Set(params.keys()).size !== params.size) throw new MetadataError("INVALID_INPUT");
    const candidates = await getMetadata().search(session.user, Object.fromEntries(params));
    return Response.json({ candidates }, { headers });
  } catch (error) {
    const { code, message, retryable, status } = error instanceof MetadataError
      ? error : new MetadataError("UNAVAILABLE");
    return Response.json({ error: { code, message, retryable }, requestId }, { status, headers });
  }
}
