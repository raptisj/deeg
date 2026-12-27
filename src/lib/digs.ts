import { z } from "zod";
import { discoveryItem, libraryStatus } from "./discovery";
import { shopSlug } from "./shops";

export const inactivityMs = 2 * 60 * 60 * 1000;

const paging = {
  cursor: z.uuid().optional(),
  limit: z.string().regex(/^[1-9]\d?$/).transform(Number).pipe(z.int().max(20)).default(20),
};
const want = z.literal("want").optional();
const query = z.union([
  z.strictObject({ view: z.literal("home") }),
  z.strictObject({ view: z.literal("archive"), ...paging }),
  z.strictObject({ view: z.literal("shop"), shopId: z.uuid(), status: want, ...paging }),
  z.strictObject({ view: z.literal("detail"), anchor: z.uuid(), status: libraryStatus.optional(), ...paging }),
]);
export type DigQuery = z.output<typeof query>;

export function parseDigQuery(params: URLSearchParams) {
  if (new Set(params.keys()).size !== params.size) return undefined;
  return query.safeParse(Object.fromEntries(params)).data;
}

const dig = z.strictObject({
  id: z.uuid(),
  shop: z.strictObject({ name: z.string(), neighbourhood: z.string(), slug: shopSlug, active: z.boolean() }).nullable(),
  start: z.iso.datetime(), end: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
  scans: z.int().positive(), searches: z.int().nonnegative(), albums: z.int().positive(),
  wanted: z.int().nonnegative(), have: z.int().nonnegative(), matches: z.int().nonnegative(),
  items: z.array(discoveryItem).max(20),
});
export const digPage = z.strictObject({
  digs: z.array(dig).max(20), nextCursor: z.uuid().nullable(), now: z.iso.datetime(),
});
export type Dig = z.infer<typeof dig>;
export type DigPage = z.infer<typeof digPage>;

export function digCount({ scans, searches }: Pick<Dig, "scans" | "searches">) {
  // The API's scans total includes all entries, even those outside the preview.
  const covers = scans - searches;
  return [
    covers > 0 && (covers === 1 ? "1 scan" : covers + " scans"),
    searches > 0 && (searches === 1 ? "1 manual search" : searches + " manual searches"),
  ].filter(Boolean).join(" · ");
}

export function homeSections(digs: Dig[]) {
  const current = digs[0]?.expiresAt ? digs[0] : undefined;
  const recent = digs.slice(current ? 1 : 0, current ? 4 : 3);
  return { current, recent, scans: recent.flatMap(dig => dig.items.map(item => ({ ...item, branch: dig.shop }))).slice(0, 3) };
}
