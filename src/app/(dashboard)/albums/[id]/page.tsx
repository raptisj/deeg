import { requireUser } from "@/server/session";
import { Placeholder } from "@/components/placeholder";

export const metadata = { title: "Album details" };

export default async function Albumdetails() {
  await requireUser();
  return (
    <Placeholder title="Album details" message="Album details are coming soon." />
  );
}
