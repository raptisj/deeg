import { requireUser } from "@/server/session";
import { Library } from "@/features/discovery/library";

export const metadata = { title: "Bookmarks" };

export default async function Bookmarks() {
  await requireUser();
  return (
    <>
      <h1>Bookmarks</h1>
      <Library collection="bookmarks" />
    </>
  );
}
