import Link from "next/link";
import { infoPages, sourceUrl } from "@/lib/info-pages";

export function Footer() {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-7 text-sm text-muted-foreground">
      <span className="flex items-center gap-2">
        <span className="text-xl font-black tracking-tighter text-foreground">deeg</span>
        © {new Date().getFullYear()}
      </span>
      <nav aria-label="Information" className="flex flex-wrap gap-x-5 underline-offset-4">
        {infoPages.map(({ href, label }) => (
          <Link key={href} href={href} className="py-2 hover:underline">{label}</Link>
        ))}
        <a href={sourceUrl} className="py-2 hover:underline">GitHub</a>
      </nav>
    </footer>
  );
}
