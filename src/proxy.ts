import { NextResponse, type NextRequest } from "next/server";
import { discoverLimiter } from "./server/services/public-discover";

const limit = discoverLimiter();

export function proxy(request: NextRequest) {
  if (process.env.PUBLIC_DISCOVER_ENABLED !== "true") return NextResponse.next();
  // Only opt into a header overwritten by the trusted ingress. Otherwise
  // all visitors share one conservative budget, regardless of spoofed headers.
  const header = process.env.DISCOVER_CLIENT_IP_HEADER;
  const ip = !header ? "127.0.0.1" :
    /^[a-z0-9-]+$/i.test(header) ? request.headers.get(header) ?? "" : "";
  const denied = limit(ip);
  if (denied) return new NextResponse("Please try again shortly.", denied);
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/discover/:path*", "/sitemap.xml"] };
