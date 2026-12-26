import { ChevronRight, History, Settings } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { infoPages } from "@/lib/info-pages";
import { AccountCard } from "./account-card";

export const metadata = { title: "Profile" };

const items = [
  { href: "/history", id: "history", title: "History", description: "View your scans and verified searches.", icon: History },
  { href: "/settings", id: "settings", title: "Settings", description: "Manage your scan settings and billing.", icon: Settings },
];

export default function Profile() {
  return (
    <>
      <h1>Profile</h1>
      <AccountCard />
      <Card className="mt-4 gap-0 divide-y py-0">
        {items.map(({ href, id, title, description, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-labelledby={`profile-${id}-title`}
            aria-describedby={`profile-${id}-description`}
            className="flex items-center gap-4 px-6 py-4 first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent/10 focus-visible:outline-offset-[-4px]"
          >
            <Icon aria-hidden className="size-5 shrink-0" />
            <span className="min-w-0 flex-1">
              <span id={`profile-${id}-title`} className="block font-semibold">{title}</span>
              <span id={`profile-${id}-description`} className="block text-sm text-muted-foreground">
                {description}
              </span>
            </span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        ))}
      </Card>
      <nav aria-labelledby="help-title" className="mt-8">
        <h2 id="help-title" className="mb-3 text-lg font-bold">Help &amp; information</h2>
        <Card className="gap-0 divide-y py-0">
          {infoPages.map(({ href, title }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center justify-between px-6 py-4 font-semibold first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent/10 focus-visible:outline-offset-[-4px]"
            >
              {title}
              <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
            </Link>
          ))}
        </Card>
      </nav>
    </>
  );
}
