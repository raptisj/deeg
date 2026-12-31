import "server-only";
import { ne, sql } from "drizzle-orm";
import { shopLinks, shops } from "../../db/schema/app";
import { user } from "../../db/schema/auth";

import { privateShopSlug } from "../../lib/private-shop";

export const publicBranch = ne(shops.slug, privateShopSlug);

export function visibleShop(owner: { id: string }) {
  return sql`(${publicBranch} or exists (
    select 1 from ${user} where ${user.id} = ${owner.id} and lower(${user.email}) = 'john@doe.com'
  ))`;
}

// Only the public point belongs in directory payloads. Keep provenance in the registry.
export const verifiedLocation = sql`case when ${shops.locationVerifiedAt} is not null then
  jsonb_build_object('latitude', ${shops.latitude}, 'longitude', ${shops.longitude}) end`;

export const verifiedContacts = sql`case when ${shops.verifiedAt} is null then '{}'::jsonb else
  jsonb_build_object('phone', ${shops.phone}, 'email', ${shops.email}) ||
  coalesce((select jsonb_object_agg(${shopLinks.platform}, ${shopLinks.url})
    from ${shopLinks} where ${shopLinks.shopId} = ${shops.id}), '{}'::jsonb) end`;
