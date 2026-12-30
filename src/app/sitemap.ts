import type { MetadataRoute } from "next";
import { cityGuides } from "@/lib/city-guide";
import { publicAlbumsEnabled } from "@/server/public-albums";
import { canonical, publicReads } from "./(dashboard)/discover/data";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const paths = ["/"];
  if (process.env.PUBLIC_DISCOVER_ENABLED === "true") {
    const result = await publicReads().readAdmitted({ page: "directory" });
    if (result.status !== 200 || !Array.isArray(result.data)) throw new Error("Directory unavailable");
    paths.push("/discover", "/discover/shops");
    if (publicAlbumsEnabled()) paths.push("/discover/albums");
    for (const guide of cityGuides(result.data)) paths.push(guide.path);
    for (const branch of result.data) paths.push("/discover/shops/" + branch.slug);
  }
  return paths.map(path => ({ url: canonical(path) }));
}
