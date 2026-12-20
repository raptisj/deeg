import { contacts } from "./shop-links.mjs";
import { z } from "zod";

export const shopLabel = z.strictObject({
  id: z.uuid(),
  name: z.string().min(1),
  neighbourhood: z.string().min(1),
  city: z.string().min(1),
  address: z.string().min(1),
});
export type Shop = z.infer<typeof shopLabel>;
export const shopSlug = z.string().max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const shopList = z.array(shopLabel.extend({
  country: z.string().min(1), contacts,
  slug: shopSlug, lastScan: z.iso.datetime().nullable(),
  discoveries: z.int().nonnegative(), wanted: z.int().nonnegative(),
}));
export type Branch = z.infer<typeof shopList>[number];
export const albumShops = z.array(z.strictObject({
  shop: shopLabel.extend({ slug: shopSlug, active: z.boolean() }).nullable(),
  scans: z.array(z.strictObject({ id: z.uuid(), scannedAt: z.iso.datetime() })).min(1),
}));

export function branchLabel({ id, name, address, neighbourhood, city }: Shop): Shop {
  return { id, name, address, neighbourhood, city };
}
export const editShop = z.strictObject({ shopId: z.uuid().nullable() });
