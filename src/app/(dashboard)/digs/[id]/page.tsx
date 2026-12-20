import { requireUser } from "@/server/session";
import { DigDetail } from "@/features/digs/detail";
import { z } from "zod";

export const metadata = { title: "Dig" };

export default async function Dig({ params }: PageProps<"/digs/[id]">) {
  await requireUser();
  const anchor = z.uuid().safeParse((await params).id).data;
  return <DigDetail anchor={anchor ?? ""} />;
}
