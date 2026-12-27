"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { filterShops, type Branch } from "@/lib/shops";

const cityKey = "deeg-shop-city";

function savedCity() {
  try {
    return localStorage.getItem(cityKey) ?? "";
  } catch {
    return "";
  }
}

export function useShopFilters(branches: Branch[] = []) {
  const [preferredCity, setPreferredCity] = useState(savedCity);
  const [search, setSearch] = useState("");
  const { cities, city, recent, others } = filterShops(branches, preferredCity, search);

  function chooseCity(value: string) {
    setPreferredCity(value);
    try {
      if (value) localStorage.setItem(cityKey, value);
      else localStorage.removeItem(cityKey);
    } catch {
      // Filtering still works when browser storage is disabled.
    }
  }

  const controls = branches.length > 0 && (
    <div>
      <div className="flex items-center gap-2">
        {cities.length > 1 && (
          <NativeSelect
            aria-label="Filter by city"
            className="h-11 w-[45%] max-w-48 min-w-0 rounded-xl px-2 py-0"
            value={city}
            onChange={(event) => chooseCity(event.target.value)}
          >
            <NativeSelectOption value="">All cities</NativeSelectOption>
            {cities.map((name) => (
              <NativeSelectOption key={name} value={name}>{name}</NativeSelectOption>
            ))}
          </NativeSelect>
        )}
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border bg-card px-3 focus-within:ring-2">
          <Search size={16} aria-hidden className="shrink-0 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search shops"
            placeholder="Search shops"
            maxLength={200}
            className="w-full text-base outline-none"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </div>
      {!recent.length && !others.length && (
        <p role="status" className="mt-4 text-sm">
          No matching shops.{" "}
          <button type="button" className="font-semibold underline" onClick={() => setSearch("")}>
            Clear search
          </button>
        </p>
      )}
    </div>
  );

  return { controls, recent, others };
}
