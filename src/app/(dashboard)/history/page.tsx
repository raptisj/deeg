import { requireUser } from "@/server/session";
import { Placeholder } from "@/components/placeholder";

export const metadata = { title: "History" };

export default async function History() {
  await requireUser();
  return (
    <Placeholder title="History" message="Your confirmed scans will appear here." />
  );
}
