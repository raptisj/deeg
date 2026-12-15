"use client";

import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { request } from "@/lib/api";
import { editInput, suggestions, type InsightContent, type Interpretation } from "@/lib/insights";

export const groups = [
  ["genres", "Genres"],
  ["subgenres", "Subgenres"],
  ["moods", "Moods"],
  ["characteristics", "Musical characteristics"],
  ["instrumentation", "Instrumentation"],
] as const;
type Field = (typeof groups)[number][0];
const input = "block w-full min-w-0 rounded-xl border bg-background p-3 font-normal";

export function InsightEditor({ data, busy, onCancel, onSave }: {
  data: Interpretation;
  busy: boolean;
  onCancel: () => void;
  onSave: (content: InsightContent) => void;
}) {
  const { data: options } = useQuery({
    queryKey: ["tag-suggestions", data.revision],
    queryFn: ({ signal }) => request("/api/tags", suggestions, { signal }),
  });
  const [values, setValues] = useState<InsightContent>(() => {
    const { genres, subgenres, moods, characteristics, instrumentation, summary, context } = data;
    return { genres, subgenres, moods, characteristics, instrumentation, summary, context };
  });
  const [pending, setPending] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState("");

  function withTag(field: Field) {
    const value = pending[field]?.trim().normalize("NFC").toLowerCase().replace(/\s+/gu, " ");
    const current = values[field];
    return !value || current.includes(value) ? current : [...current, value];
  }

  function add(field: Field) {
    setValues({ ...values, [field]: withTag(field) });
    setPending({ ...pending, [field]: "" });
    setError("");
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const personal = { ...values, context: values.context?.trim() || null };
    // Include a final typed tag even when the user skipped the plus button.
    for (const [field] of groups) personal[field] = withTag(field);
    const valid = editInput.safeParse({ revision: data.revision, personal });
    if (!valid.success || !valid.data.personal) {
      setError("Enter a summary and up to 12 tags per group, each 80 characters or fewer.");
      return;
    }
    onSave(valid.data.personal);
  }

  return (
    <form onSubmit={save}>
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        <legend className="mb-2 font-semibold">Edit interpretation</legend>
        <p className="text-sm text-muted-foreground">
          Changes are private and update your related discoveries. Your original stays available.
        </p>
        <label className="block space-y-2 font-semibold">
          Summary
          <textarea required maxLength={1200} rows={5} className={input} value={values.summary}
            onChange={event => setValues({ ...values, summary: event.target.value })} />
        </label>
        {groups.map(([field, label]) => {
          const category = field === "subgenres" ? "genres" : field;
          const full = values[field].length >= 12;
          return (
            <fieldset key={field} className="min-w-0 space-y-2">
              <legend className="mb-2 font-semibold">{label}</legend>
              <div className="flex flex-wrap gap-2">
                {values[field].map(tag => (
                  <button type="button" key={tag} aria-label={`Remove ${tag} from ${label}`}
                    className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-xl bg-background px-3 text-left text-sm hover:underline"
                    onClick={() => setValues({ ...values, [field]: values[field].filter(t => t !== tag) })}>
                    <span className="min-w-0 wrap-anywhere">{tag}</span><X size={15} className="shrink-0" aria-hidden />
                  </button>
                ))}
              </div>
              {full ? <p className="text-sm">12 tags added. Remove one to add another.</p> : (
                <div className="flex gap-2">
                  <input aria-label={`New tag for ${label}`} className={input} maxLength={80}
                    list={`options-${field}`} placeholder="Add a tag" value={pending[field] ?? ""}
                    onChange={event => setPending({ ...pending, [field]: event.target.value })}
                    onKeyDown={event => {
                      if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        add(field);
                      }
                    }} />
                  <datalist id={`options-${field}`}>
                    {options?.filter(t => t.category === category && !values[field].includes(t.name))
                      .map(t => <option key={t.name} value={t.name} />)}
                  </datalist>
                  <button type="button" className="rounded-full bg-primary p-3 text-primary-foreground disabled:opacity-40"
                    disabled={!pending[field]?.trim()} aria-label={`Add tag to ${label}`} onClick={() => add(field)}>
                    <Plus aria-hidden size={20} />
                  </button>
                </div>
              )}
            </fieldset>
          );
        })}
        <label className="block space-y-2 font-semibold">
          Context
          <textarea maxLength={1200} rows={4} className={input} value={values.context ?? ""}
            onChange={event => setValues({ ...values, context: event.target.value })} />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" className="rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground">
            {busy ? "Saving…" : "Save changes"}
          </button>
          <button type="button" onClick={onCancel} className="py-2 underline">Cancel</button>
        </div>
      </fieldset>
    </form>
  );
}
