import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { duration, parseSelection, storeSelection } from "../src/features/shops/session";

test("the shop expires at two hours, is account-specific and ignores corrupt storage", () => {
  const shop = { id: randomUUID(), name: "Demo", address: "Road", neighbourhood: "Centre", city: "City" };
  const raw = JSON.stringify({ owner: "one", shop, expires: duration });
  expect(parseSelection(raw, "one", duration - 1)?.shop).toEqual(shop);
  expect(parseSelection(raw, "one", duration)).toBeNull();
  expect(parseSelection(raw, "one", -1)).toBeNull();
  expect(parseSelection(raw, "two", 0)).toBeNull();
  expect(parseSelection("bad", "one", 0)).toBeNull();
  expect(() => storeSelection(null)).not.toThrow();
});
