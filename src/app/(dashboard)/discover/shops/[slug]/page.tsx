import { notFound } from "next/navigation";
import { ShopDirectory } from "@/features/shops/directory";
import { shopSlug } from "@/lib/shops";
import { requireUser } from "@/server/session";

export const metadata = { title: "Record shop" };

export default async function ShopPage({ params }: PageProps<"/discover/shops/[slug]">) {
  await requireUser();
  const slug = shopSlug.safeParse((await params).slug).data;
  if (!slug) notFound();
  return <ShopDirectory slug={slug} />;
}
