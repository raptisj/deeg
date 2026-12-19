import { ShopDirectory } from "@/features/shops/directory";
import { requireUser } from "@/server/session";

export const metadata = { title: "Discover" };

export default async function Discover() {
  await requireUser();
  return <>
    <h1>Discover</h1>
    <h2 className="mt-7 text-xl font-bold">Record shops</h2>
    <ShopDirectory />
  </>;
}
