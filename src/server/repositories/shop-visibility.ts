import "server-only";
import { ne, sql } from "drizzle-orm";
import { shopLinks, shops } from "../../db/schema/app";
import { user } from "../../db/schema/auth";

// The stable slug identifies the same branch in both registries, even after a rename.
export const publicBranch = ne(shops.slug, 'johns-test-shop-skg');

export function visibleShop(owner: { id: string }) {
  return sql`(${publicBranch} or exists (
    select 1 from ${user} where ${user.id} = ${owner.id} and lower(${user.email}) = 'john@doe.com'
  ))`;
}

export const verifiedContacts = sql`case when ${shops.verifiedAt} is null then '{}'::jsonb else
  jsonb_build_object('phone', ${shops.phone}, 'email', ${shops.email}) ||
  coalesce((select jsonb_object_agg(${shopLinks.platform}, ${shopLinks.url})
    from ${shopLinks} where ${shopLinks.shopId} = ${shops.id}), '{}'::jsonb) end`;
