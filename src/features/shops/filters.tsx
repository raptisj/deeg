"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { MenuSelect } from "@/components/ui/select";
import { filterShops, type Branch } from "@/lib/shops";

const cityKey = "deeg-shop-city";

// Radix reserves the empty value for placeholders. Prefix city names to keep "all" distinct.
const cityPrefix = "city:";

function savedCity() {
  try {
    return localStorage.getItem(cityKey) ?? "";
  } catch {
    return "";
  }
}

export function useShopFilters(branches: Branch[] = [], initial?: { search: string; city: string } | null) {
  const [preferredCity, setPreferredCity] = useState(() => initial?.city ?? savedCity());
  const [search, setSearch] = useState(initial?.search ?? "");
  const { cities, city, recent, others } = filterShops(branches, preferredCity, search);

  const input = useRef<HTMLInputElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const showSearch = cities.length < 2 || searchOpen || search.length > 0;

  function toggleSearch() {
    if (showSearch) {
      setSearch("");
      setSearchOpen(false);
    } else {
      // Focus during the tap so mobile browsers open the keyboard.
      flushSync(() => setSearchOpen(true));
      input.current?.focus();
    }
  }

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
          <MenuSelect
            aria-label="Filter by city"
            className={cn(
              "h-11 min-w-0 rounded-xl px-2 py-0 focus:outline-hidden focus:ring-2 md:w-[45%] md:max-w-48",
              showSearch && "max-md:hidden",
            )}
            value={city ? cityPrefix + city : "all"}
            options={[
              { value: "all", label: "All cities" },
              ...cities.map((name) => ({ value: cityPrefix + name, label: name })),
            ]}
            onValueChange={(value) => chooseCity(value === "all" ? "" : value.slice(cityPrefix.length))}
          />
        )}
        <label className={cn(
          "flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border bg-card px-3 focus-within:ring-2",
          !showSearch && "max-md:hidden",
        )}>
          <Search size={16} aria-hidden className="shrink-0 text-muted-foreground" />
          <Input
            ref={input}
            type="search"
            aria-label="Search shops"
            placeholder="Search shops"
            maxLength={200}
            className="w-full text-base outline-none"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        {cities.length > 1 && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0 rounded-xl bg-card md:hidden"
            aria-label={showSearch ? "Close shop search" : "Search shops"}
            onClick={toggleSearch}
          >
            {showSearch ? <X size={19} aria-hidden /> : <Search size={19} aria-hidden />}
          </Button>
        )}
      </div>
      {showSearch && city && (
        <p className="mt-2 text-sm text-muted-foreground wrap-anywhere md:hidden">
          Searching in {city}
        </p>
      )}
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

  return { controls, recent, others, search, city };
}
