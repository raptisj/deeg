"use client";

import { useId, useRef, useState, type RefObject } from "react";
import { Input } from "@/components/ui/input";
import type { PublicBranch } from "@/lib/shops";

export type ShopQuery = { search: string; selectedSlug?: string };

export function ShopSearch({ input, matches, search, onChange, label, placeholder, className }: {
  input?: RefObject<HTMLInputElement | null>;
  matches: PublicBranch[];
  search: string;
  onChange: (query: ShopQuery) => void;
  label: string;
  placeholder?: string;
  className: string;
}) {
  const id = useId();
  const localInput = useRef<HTMLInputElement>(null);
  const field = input ?? localInput;
  const [expanded, setExpanded] = useState(false);
  const [index, setIndex] = useState(-1);
  const eligible = search.trim().length >= 2 && matches.length > 0;
  const open = expanded && eligible;
  const active = open && matches[index] ? id + "-" + index : undefined;

  function close() {
    setExpanded(false);
    setIndex(-1);
  }

  function choose(branch: PublicBranch) {
    close();
    onChange({ search: branch.name, selectedSlug: branch.slug });
  }

  return <>
    <Input ref={field} type="search" role="combobox" autoComplete="off" maxLength={200}
      aria-label={label} placeholder={placeholder ?? label} className={className}
      aria-autocomplete="list" aria-expanded={open} aria-controls={open ? id : undefined}
      aria-activedescendant={active} value={search}
      onFocus={() => setExpanded(true)} onClick={() => setExpanded(true)} onBlur={close}
      onChange={event => {
        setIndex(-1);
        setExpanded(true);
        onChange({ search: event.target.value });
      }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape" && open) {
          event.preventDefault();
          close();
        } else if (event.key === "Enter" && active) {
          event.preventDefault();
          choose(matches[index]);
        } else if (eligible && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
          event.preventDefault();
          const next = event.key === "ArrowDown" ? (index + 1) % matches.length
            : index <= 0 ? matches.length - 1 : index - 1;
          setExpanded(true);
          setIndex(next);
          requestAnimationFrame(() => document.getElementById(id + "-" + next)?.scrollIntoView({ block: "nearest" }));
        }
      }}
    />
    {open && <ul id={id} role="listbox" aria-label="Matching shops"
      className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(16rem,35dvh)] divide-y overflow-y-auto overscroll-contain rounded-xl border bg-card shadow-lg">
      {matches.map((branch, i) => <li key={branch.slug} id={id + "-" + i} role="option"
        aria-selected={i === index} className="cursor-pointer px-3 py-2 wrap-anywhere hover:bg-muted aria-selected:bg-muted"
        onMouseDown={event => event.preventDefault()} onClick={() => {
          choose(branch);
          field.current?.blur();
        }}>
        <span className="block font-semibold">{branch.name}</span>
        <span className="block text-sm text-muted-foreground">{branch.address} · {branch.city}</span>
      </li>)}
    </ul>}
  </>;
}
