import { requireUser } from "@/server/session";
import { Library } from "@/features/discovery/library";

export const metadata = { title: "Library" };

export default async function LibraryPage() {
  await requireUser();
  return (
    <>
      <h1 id="list-title" tabIndex={-1}>Library</h1>
      <Library collection="library" />
    </>
  );
}
