import { Settings } from "lucide-react";
import Link from "next/link";

export function SettingsLink({ className }: { className: string }) {
  return (
    <Link href="/settings" aria-label="Settings"
      className={`rounded-full border p-3 hover:bg-white ${className}`}>
      <Settings aria-hidden size={20} />
    </Link>
  );
}
