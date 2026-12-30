import "server-only";
import { cache } from "react";
import { getDb } from "@/db";
import { optionalUser, requireUser } from "@/server/session";
import { publicDiscoverRepository } from "@/server/repositories/public-discover";
import { publicDiscover } from "@/server/services/public-discover";

let service: ReturnType<typeof publicDiscover> | undefined;
export function publicReads() {
  return service ??= publicDiscover(publicDiscoverRepository(getDb()));
}

export const discover = cache(async (slug?: string) => {
  if (process.env.PUBLIC_DISCOVER_ENABLED !== "true") {
    await requireUser();
    return { signedIn: true, enabled: false, branches: [] };
  }
  const signedIn = !!(await optionalUser());
  const result = await publicReads().readAdmitted({ page: "directory" });
  if (result.status === 503) return { signedIn, enabled: true, branches: null };
  const data = result.status === 200 ? result.data : null;
  const branches = Array.isArray(data) ? data : [];
  return { signedIn, enabled: true, directory: branches,
    branches: slug ? branches.filter(branch => branch.slug === slug) : branches };
});

export function canonical(path: string) {
  return new URL(path, process.env.BETTER_AUTH_URL).href;
}
