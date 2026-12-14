import { Placeholder } from "@/components/placeholder";
import Link from "next/link";

export const metadata = { title: "Settings" };

export default function Settings() {
  return (
    <>
      <Placeholder title="Settings" message="Account and AI settings are coming soon." />
      <Link className="mt-5 inline-block underline" href="/sign-in">Sign in</Link>
    </>
  );
}
