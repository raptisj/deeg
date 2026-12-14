import "server-only";
import { validateEnvironment } from "@/server/env";
import "./globals.css";

validateEnvironment(process.env);

export const metadata = {
  title: { default: "deeg", template: "%s · deeg" },
  description: "Discover music through album covers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
