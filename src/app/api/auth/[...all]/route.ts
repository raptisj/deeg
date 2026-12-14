import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";

export const runtime = "nodejs";

// Expose only the Better Auth flows supported by this application.
const allowed = /^\/api\/auth\/(sign-up\/email|sign-in\/(email|social)|sign-out|get-session|callback\/google|verify-email|request-password-reset|reset-password(?:\/[a-zA-Z0-9_-]+)?)$/;

async function handle(request: Request) {
  if (!allowed.test(new URL(request.url).pathname)) return new Response(null, { status: 404 });
  try {
    if (request.method === "POST" && request.headers.get("origin") !== process.env.BETTER_AUTH_URL) {
      return new Response(null, { status: 403 });
    }
    const handlers = toNextJsHandler(getAuth());
    return await (request.method === "GET" ? handlers.GET : handlers.POST)(request);
  } catch {
    return Response.json({ message: "Authentication unavailable" }, { status: 503 });
  }
}

export { handle as GET, handle as POST };
