import { z } from "zod";
import { ShopMapProvider } from "@/features/shops/shop-view-switch";

export default function DiscoverLayout({ children }: { children: React.ReactNode }) {
  const style = z.url({ protocol: /^https$/ }).refine(value => {
    const url = new URL(value);
    return !url.username && !url.password;
  }).safeParse(process.env.SHOP_MAP_STYLE_URL || "https://tiles.openfreemap.org/styles/positron");
  return <ShopMapProvider styleUrl={style.success ? style.data : null}>
    {children}
  </ShopMapProvider>;
}
