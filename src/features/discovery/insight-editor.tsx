"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useId, useState, type FormEvent } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Check, Search } from "lucide-react";
import { InsightTag } from "./insight-tag";
import { request } from "@/lib/api";
import {
  replacements, suggestions, tagLimit, type Changes, type Interpretation,
  type TagField, type TagOption,
} from "@/lib/insights";

export const groups = [
  ["genres", "Genres"],
  ["subgenres", "Subgenres"],
  ["moods", "Moods"],
  ["characteristics", "Musical characteristics"],
  ["instrumentation", "Instrumentation"],
] as const;
const input = "block w-full min-w-0 rounded-xl border bg-background p-3 font-normal";

function Picker({ field, label, selected, onChange }: {
  field: TagField;
  label: string;
  selected: TagOption[];
  onChange: (value: TagOption[]) => void;
}) {
  const list = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  const full = selected.length >= tagLimit;
  const results = useInfiniteQuery({
    queryKey: ["tag-options", field, query],
    enabled: open && !full,
    initialPageParam: 0,
    getNextPageParam: (page: typeof suggestions._output) => page.next,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ category: field, q: query, offset: String(pageParam) });
      return request("/api/tags?" + params, suggestions, { signal });
    },
  });
  const options = results.data?.pages.flatMap(page => page.items)
    .filter(option => !selected.some(tag => tag.id === option.id)) ?? [];
  function select(tag: TagOption) {
    if (full || selected.some(value => value.id === tag.id)) return;
    onChange([...selected, tag]);
    setQuery("");
    setIndex(-1);
    setOpen(false);
  }
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="mb-2 font-semibold">{label}
        <span className="ml-2 text-sm font-normal text-muted-foreground" aria-live="polite">
          {selected.length} / {tagLimit}
        </span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {selected.map(tag => (
          <InsightTag key={tag.id} tag={tag.label} remove={{
            group: label, onClick: () => onChange(selected.filter(t => t.id !== tag.id)),
          }} />
        ))}
      </div>
      {full ? <p className="text-sm">Remove a tag to choose another.</p> : (
        <div onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setOpen(false);
            setIndex(-1);
          }
        }}>
          <div className="relative">
            <Search size={16} aria-hidden className="pointer-events-none absolute top-4 left-3 text-muted-foreground" />
            <Input className={input + " pl-10"} role="combobox" autoComplete="off"
              aria-label={`Search ${label}`} aria-expanded={open} aria-controls={open ? list : undefined}
              aria-autocomplete="list" aria-activedescendant={open && options[index] ? list + index : undefined}
              maxLength={80} placeholder="Search by name or alias" value={query}
              onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
              onChange={event => { setOpen(true); setQuery(event.target.value); setIndex(-1); }}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Escape") { setOpen(false); setIndex(-1); }
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (open && options[index]) select(options[index]);
                }
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  setOpen(true);
                  if (!options.length) return;
                  const next = event.key === "ArrowDown" ? (index + 1) % options.length :
                    index <= 0 ? options.length - 1 : index - 1;
                  setIndex(next);
                  document.getElementById(list + next)?.scrollIntoView({ block: "nearest" });
                }
              }} />
          </div>
          {open && (
            <div className="mt-1 rounded-xl border bg-background p-1 shadow-sm">
              <div role="listbox" id={list} aria-label={label} className="max-h-52 overflow-y-auto">
                {options.map((tag, i) => (
                  <button type="button" key={tag.id} role="option" aria-selected={i === index}
                    id={list + i} tabIndex={-1} onMouseDown={event => event.preventDefault()}
                    onClick={() => select(tag)}
                    className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left wrap-anywhere hover:bg-muted aria-selected:bg-muted">
                    {tag.label}{i === index && <Check size={16} aria-hidden />}
                  </button>
                ))}
              </div>
              {results.isPending ? <p role="status" className="p-3 text-sm">Searching…</p> :
                results.isError ? <p role="alert" className="p-3 text-sm">Couldn’t load tags. Try again.</p> :
                !options.length && !results.hasNextPage && (
                  <p role="status" className="p-3 text-sm">No more matches. Try another search.</p>
                )}
              {results.hasNextPage && (
                <Button type="button" variant="plain" aria-disabled={results.isFetchingNextPage}
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => { if (!results.isFetchingNextPage) void results.fetchNextPage(); }}>
                  {results.isFetchingNextPage ? "Loading…" : "Load more"}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}

export function InsightEditor({ formId, data, busy, setError, onSave }: {
  data: Interpretation;
  busy: boolean;
  formId: string;
  setError: (message: string) => void;
  onSave: (changes: Changes) => void;
}) {
  const [summary, setSummary] = useState(data.summary);
  const [context, setContext] = useState(data.context ?? "");
  const [values, setValues] = useState(data.selections);
  const [replace, setReplace] = useState<Partial<Record<TagField, boolean>>>({});

  function save(event: FormEvent) {
    event.preventDefault();
    const changes: Changes = {};
    if (summary.trim() !== data.summary) changes.summary = summary.trim();
    if ((context.trim() || null) !== data.context) changes.context = context.trim() || null;
    const ids = (field: TagField) => values[field].map(tag => tag.id);
    for (const [field] of groups) {
      if (replace[field] || JSON.stringify(ids(field)) !== JSON.stringify(data.selections[field].map(t => t.id))) {
        changes[field] = ids(field);
      }
    }
    if (data.genreSource === "musicbrainz" && (changes.genres || changes.subgenres)) {
      changes.genres = ids("genres");
      changes.subgenres = ids("subgenres");
    }
    if (!Object.keys(changes).length) return setError("Choose a tag or edit the text before saving.");
    const valid = replacements.safeParse(changes);
    if (!valid.success) return setError("Check your summary and selections.");
    setError("");
    onSave(valid.data);
  }

  return (
    <form id={formId} onSubmit={save}>
      <fieldset disabled={busy} className="min-w-0 space-y-5 [&_:is(input,textarea,button)]:scroll-mt-32">
        <legend className="sr-only">Edit insights</legend>
        <p className="text-sm text-muted-foreground">
          Changes are private. Choose up to five tags per group. Search text is never saved.
        </p>
        <Label className="block space-y-2 font-semibold">
          Summary
          <Textarea required maxLength={1200} rows={5} value={summary} className={input}
            onChange={event => setSummary(event.target.value)} />
        </Label>
        {groups.map(([field, label]) => {
          const saved = data.savedTags?.[field];
          const differs = saved?.length && (saved.length !== data[field].length ||
            saved.some((value, i) => value.toLowerCase() !== data[field][i]?.toLowerCase()));
          const historical = differs && !(data.genreSource === "musicbrainz" && field.endsWith("genres"));
          return (
            <div key={field} className="space-y-2">
              {historical && (
                <div className="space-y-1 rounded-xl bg-muted p-3 text-sm wrap-anywhere">
                  <p>Saved {label.toLowerCase()} · {saved.join(", ")}</p>
                  <button type="button" className="min-h-11 font-semibold underline" onClick={() => {
                    setReplace({ ...replace, [field]: !replace[field] });
                    setValues({ ...values, [field]: data.selections[field] });
                  }}>{replace[field] ? "Keep saved values" : "Replace with up to five selections"}</button>
                </div>
              )}
              {(!historical || replace[field]) && (
                <Picker field={field} label={label} selected={values[field]}
                  onChange={tags => { setValues({ ...values, [field]: tags }); setError(""); }} />
              )}
            </div>
          );
        })}
        <Label className="block space-y-2 font-semibold">
          Context
          <Textarea maxLength={1200} rows={4} value={context} className={input}
            onChange={event => setContext(event.target.value)} />
        </Label>
      </fieldset>
    </form>
  );
}
