import "server-only";
import { sql } from "drizzle-orm";
import { shops } from "../../db/schema/app";
import { user } from "../../db/schema/auth";

// The stable slug identifies the same branch in both registries, even after a rename.
export function visibleShop(owner: { id: string }) {
  return sql`(${shops.slug} <> 'johns-test-shop-skg' or exists (
    select 1 from ${user} where ${user.id} = ${owner.id} and lower(${user.email}) = 'john@doe.com'
  ))`;
}
