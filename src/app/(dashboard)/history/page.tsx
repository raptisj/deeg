import { requireUser } from "@/server/session";
import { Library } from "@/features/discovery/library";

export const metadata = { title: "History" };

export default async function History() {
  await requireUser();
  return (
    <>
      <h1 id="list-title" tabIndex={-1}>History</h1>
      <Library collection="scans" />
    </>
  );
}
