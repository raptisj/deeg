import { notFound } from "next/navigation";
import { canonical } from "../data";
import { DirectoryPage } from "../view";

export async function generateMetadata() {
  if (process.env.PUBLIC_DISCOVER_ENABLED !== "true") notFound();
  return { title: "Record shops", alternates: { canonical: canonical("/discover/shops") } };
}

export default function Shops() {
  if (process.env.PUBLIC_DISCOVER_ENABLED !== "true") notFound();
  return <DirectoryPage />;
}
