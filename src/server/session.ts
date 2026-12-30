import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/auth";

export const optionalUser = cache(async () => {
  const requestHeaders = await headers();
  const session = await getAppSession(requestHeaders);
  if (!session) return null;
  return { id: session.user.id, name: session.user.name, email: session.user.email, emailVerified: session.user.emailVerified };
});

export const requireUser = cache(async () => {
  const owner = await optionalUser();
  if (!owner) redirect("/sign-in");
  return owner;
});
