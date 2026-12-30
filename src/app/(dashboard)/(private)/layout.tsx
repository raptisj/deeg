import { requireUser } from "@/server/session";

export default async function PrivatePages({ children }: { children: React.ReactNode }) {
  await requireUser();
  return children;
}
