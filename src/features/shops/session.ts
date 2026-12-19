import { z } from "zod";
import { shopLabel } from "../../lib/shops";

export const duration = 2 * 60 * 60 * 1000;
const selection = z.strictObject({ owner: z.string(), shop: shopLabel, expires: z.int() });
export type Selection = z.infer<typeof selection>;

export function parseSelection(raw: string | null, owner: string, now: number) {
  if (!raw) return null;
  try {
    const value = selection.safeParse(JSON.parse(raw)).data;
    return value && value.owner === owner && value.expires > now && value.expires <= now + duration
      ? value : null;
  } catch {
    return null;
  }
}

export const storageKey = "deeg-active-shop";

export function storeSelection(value: Selection | null) {
  try {
    if (value) localStorage.setItem(storageKey, JSON.stringify(value));
    else localStorage.removeItem(storageKey);
  } catch {
    // The dashboard still holds the selection in memory.
  }
}
