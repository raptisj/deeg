import { Disc3 } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getAppSession } from "@/lib/auth";
import { Footer } from "../footer";

export default async function InfoLayout({ children }: { children: React.ReactNode }) {
  const session = await getAppSession(await headers());
  return (
    <div className="mx-auto max-w-5xl px-[6%]">
      <header className="flex items-center justify-between border-b py-5 md:py-8">
        <Link href="/" className="flex items-center gap-2 text-3xl font-black tracking-tighter">
          <Disc3 aria-hidden className="size-8 fill-accent" />
          deeg
        </Link>
        <Button asChild variant="outline" className="border-black/25 px-6 py-2.5 text-sm hover:bg-black/5">
          <Link href={session ? "/profile" : "/sign-in"}>{session ? "Profile" : "Sign in"}</Link>
        </Button>
      </header>
      <main className="border-b py-10 md:py-16">
        <article className="mx-auto max-w-[65ch] leading-7 text-pretty [&_a]:underline [&_a]:decoration-accent [&_a]:decoration-2 [&_a]:underline-offset-4 [&_a]:hover:decoration-current [&_h2]:mt-9 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:tracking-tight [&_p]:mt-3 [&_time]:text-sm [&_time]:text-muted-foreground">
          {children}
        </article>
      </main>
      <Footer />
    </div>
  );
}
