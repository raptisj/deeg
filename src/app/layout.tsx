import "server-only";
import { validateEnvironment } from "@/server/env";
import { Pwa } from "@/components/pwa";
import "./globals.css";

validateEnvironment(process.env);

export const viewport = { themeColor: "#ff714b" };

export const metadata = {
  icons: {
    icon: "/icons/record.svg",
    apple: { url: "/icons/record-180.png", type: "image/png", sizes: "180x180" },
  },
  appleWebApp: { capable: true, title: "deeg" },
  title: { default: "deeg", template: "%s · deeg" },
  description: "Discover music through album covers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><Pwa />{children}</body></html>;
}
