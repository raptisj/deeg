import { Placeholder } from "@/components/placeholder";
import { requireUser } from "@/server/session";

export const metadata = { title: "Discover" };

export default async function Discover() {
  await requireUser();
  return <Placeholder title="Discover" message="Nothing to discover yet." />;
}
