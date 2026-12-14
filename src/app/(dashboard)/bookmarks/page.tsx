import { requireUser } from "@/server/session";
import { Placeholder } from "@/components/placeholder";

export const metadata = { title: "Bookmarks" };

export default async function Bookmarks() {
  await requireUser();
  return (
    <Placeholder title="Bookmarks" message="Albums you bookmark will appear here." />
  );
}
