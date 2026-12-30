import { notFound } from "next/navigation";
import { shopSlug } from "@/lib/shops";
import { canonical, discover } from "../../data";
import { DirectoryPage } from "../../view";

type Props = PageProps<"/discover/shops/[slug]">;
async function getSlug({ params }: Props) {
  const slug = shopSlug.safeParse((await params).slug).data;
  if (!slug) notFound();
  return slug;
}

export async function generateMetadata(props: Props) {
  const slug = await getSlug(props);
  const branch = (await discover(slug)).branches?.[0];
  if (!branch) return { title: "Record shop", robots: { index: false } };
  return {
    title: branch.name + " · " + branch.city,
    description: `Visit ${branch.name} at ${branch.address}, ${branch.neighbourhood}, ${branch.city}. Find directions and contact details.`,
    alternates: { canonical: canonical("/discover/shops/" + slug) },
  };
}

export default async function ShopPage(props: Props) {
  return <DirectoryPage slug={await getSlug(props)} />;
}
