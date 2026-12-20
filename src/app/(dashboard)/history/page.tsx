import { requireUser } from "@/server/session";
import { HistoryViews } from "@/features/digs/history";

export const metadata = { title: "History" };

export default async function History() {
  await requireUser();
  return (
    <>
      <h1 id="list-title" tabIndex={-1}>History</h1>
      <HistoryViews />
    </>
  );
}
