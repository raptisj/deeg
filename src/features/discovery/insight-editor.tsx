"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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

export function InsightEditor({ formId, data, busy, setError, onSave }: {
  data: Interpretation;
  busy: boolean;
  formId: string;
  setError: (message: string) => void;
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
    setError("");
    onSave(valid.data.personal);
  }

  return (
    <form id={formId} onSubmit={save}>
      <fieldset disabled={busy} className="min-w-0 space-y-5 [&_:is(input,textarea,button)]:scroll-mt-32">
        <legend className="sr-only">Edit interpretation</legend>
        <p className="text-sm text-muted-foreground">
          Changes are private and update your related discoveries. Your original stays available.
        </p>
        <Label className="block space-y-2 font-semibold">
          Summary
          <Textarea required maxLength={1200} rows={5} value={values.summary}
            onChange={event => setValues({ ...values, summary: event.target.value })} />
        </Label>
        {groups.map(([field, label]) => {
          const category = field === "subgenres" ? "genres" : field;
          const full = values[field].length >= 12;
          return (
            <fieldset key={field} className="min-w-0 space-y-2">
              <legend className="mb-2 font-semibold">{label}</legend>
              <div className="flex flex-wrap gap-2">
                {values[field].map(tag => (
                  <Button variant="plain" size="auto" type="button" key={tag} aria-label={`Remove ${tag} from ${label}`}
                    className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-xl bg-background px-3 text-left text-sm hover:underline"
                    onClick={() => setValues({ ...values, [field]: values[field].filter(t => t !== tag) })}>
                    <span className="min-w-0 wrap-anywhere">{tag}</span><X size={15} className="shrink-0" aria-hidden />
                  </Button>
                ))}
              </div>
              {full ? <p className="text-sm">12 tags added. Remove one to add another.</p> : (
                <div className="flex gap-2">
                  <Input aria-label={`New tag for ${label}`} className={`${input} [&::-webkit-calendar-picker-indicator]:hidden!`} maxLength={80}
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
                  <Button variant="plain" size="auto" type="button" className="grid size-[50px] shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground disabled:opacity-40"
                    disabled={!pending[field]?.trim()} aria-label={`Add tag to ${label}`} onClick={() => add(field)}>
                    <Plus aria-hidden size={20} />
                  </Button>
                </div>
              )}
            </fieldset>
          );
        })}
        <Label className="block space-y-2 font-semibold">
          Context
          <Textarea maxLength={1200} rows={4} value={values.context ?? ""}
            onChange={event => setValues({ ...values, context: event.target.value })} />
        </Label>
      </fieldset>
    </form>
  );
}
