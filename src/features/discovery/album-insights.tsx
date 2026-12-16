"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { Check, Pencil, Sparkles, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { interpretation, type InsightContent, type Interpretation } from "@/lib/insights";
import { ApiError, jsonBody, request } from "@/lib/api";

import { groups, InsightEditor } from "./insight-editor";

const action = "inline-flex items-center gap-1.5 py-2 font-semibold hover:underline disabled:opacity-50";

function InsightDisplay({ data }: { data: InsightContent }) {
  return (
    <>
      <p className="text-lg leading-relaxed">{data.summary}</p>
      <dl className="space-y-4">
        {groups.map(
          ([field, label]) =>
            data[field].length > 0 && (
              <div key={field}>
                <dt className="mb-1.5 font-semibold">{label}</dt>
                <dd className="flex flex-wrap gap-2">
                  {Array.from(new Set(data[field])).map((tag) => (
                    <span
                      className="max-w-full rounded-xl bg-background px-3 py-1 text-sm"
                      key={tag}
                    >
                      {tag}
                    </span>
                  ))}
                </dd>
              </div>
            ),
        )}
        {data.context && (
          <div>
            <dt className="font-semibold">Context</dt>
            <dd>{data.context}</dd>
          </div>
        )}
      </dl>
    </>
  );
}

export function AlbumInsights({
  albumId,
  initial,
}: {
  albumId: string;
  initial: Interpretation | null;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const key = useRef<string | null>("automatic");
  const started = useRef(false);
  const [data, setData] = useState(initial);
  const formId = useId();
  const [validationError, setValidationError] = useState("");
  const [editing, setEditing] = useState(false);
  function saved(result: Interpretation) {
    setData(result);
    setEditing(false);
    router.refresh();
    return client.invalidateQueries({ queryKey: ["related"] });
  }

  const generate = useMutation({
    mutationFn: () => {
      key.current ??= crypto.randomUUID();
      return request(`/api/albums/${albumId}/insights`, interpretation, {
        method: "POST",
        ...jsonBody({}, key.current),
      });
    },
    onSuccess: saved,
    onError: (error) => {
      // Preserve the key when transport failed and dispatch is uncertain.
      if (error instanceof ApiError) key.current = null;
    },
  });
  const start = generate.mutate;
  useEffect(() => {
    if (initial || started.current) return;
    function whenVisible() {
      if (started.current || document.visibilityState !== "visible") return;
      started.current = true;
      start();
    }
    whenVisible();
    document.addEventListener("visibilitychange", whenVisible);
    return () => document.removeEventListener("visibilitychange", whenVisible);
  }, [initial, start]);

  const edit = useMutation({
    mutationFn: (personal: InsightContent | null): Promise<Interpretation> =>
      request(`/api/albums/${albumId}/insights`, interpretation, {
        method: "PATCH",
        ...jsonBody({ personal, revision: data?.revision }),
      }),
    onSuccess: saved,
  });
  const error =
    generate.error instanceof ApiError
      ? generate.error.code === "DUPLICATE_REQUEST"
        ? "A previous request hasn’t returned a saved result."
        : generate.error.message
      : generate.isError
        ? "Couldn’t confirm the result. Retry to check the same request."
        : "";

  return (
    <Card className="gap-4 px-6 wrap-anywhere">
      <div className="sticky top-0 z-[1] -mx-6 -mt-3 rounded-t-2xl border-b bg-card px-6 py-3">
        <div className="flex flex-wrap items-center justify-between gap-1 md:gap-2">
          <h2 className="flex min-h-10 items-center gap-2 text-xl font-bold">
            <span title="AI interpretation"><Sparkles size={20} aria-hidden /></span>
            {data?.original ? "Your interpretation" : "About the sound"}
          </h2>
          {data && (
            <div className={`flex flex-wrap items-center gap-4 ${editing ? "basis-full md:basis-auto" : ""}`}>
              {editing ? (
                <>
                  <button key="save" type="submit" form={formId} disabled={edit.isPending} className={action}>
                    <Check size={16} aria-hidden />{edit.isPending ? "Saving…" : "Save changes"}
                  </button>
                  <button type="button" disabled={edit.isPending} className={action}
                    onClick={() => { edit.reset(); setValidationError(""); setEditing(false); }}>
                    <X size={16} aria-hidden />Cancel
                  </button>
                </>
              ) : (
                <button key="edit" type="button" disabled={edit.isPending} onClick={() => setEditing(true)} className={action}>
                  <Pencil size={16} aria-hidden />Edit
                </button>
              )}
            </div>
          )}
        </div>
        {validationError && <p className="mt-2 text-sm" role="alert">{validationError}</p>}
        {edit.isError && <p className="mt-2 text-sm" role="alert">
          {edit.error instanceof ApiError ? edit.error.message : "Couldn’t save your changes. Check your connection."}
        </p>}
      </div>
      {data?.original && <p className="text-sm text-muted-foreground">Edited by you from the original AI interpretation.</p>}
      {data && editing ? (
        <InsightEditor formId={formId} data={data} busy={edit.isPending} setError={setValidationError} onSave={edit.mutate} />
      ) : data ? (
        <>
          <InsightDisplay data={data} />
          {data.original && (
            <details className="space-y-4 border-t pt-3">
              <summary className="cursor-pointer py-2 font-medium underline">View original AI interpretation</summary>
              <InsightDisplay data={data.original} />
              <button type="button" disabled={edit.isPending} className="py-2 underline"
                onClick={() => {
                  if (window.confirm("Restore the original AI interpretation? Your personal changes will be removed.")) {
                    edit.mutate(null);
                  }
                }}>Restore original</button>
            </details>
          )}
        </>
      ) : (
        <>
          <p role="status">
            {error ? error + " Your verified album is still saved." : "Preparing the sound description…"}
          </p>
          {error && (
            <>
              <p className="text-sm text-muted-foreground">
                Retrying may incur charges under your{" "}
                <Link className="underline" href="/settings">AI settings</Link>.
              </p>
              <button
                type="button"
                onClick={() => generate.mutate()}
                className="self-start rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground"
              >
                Retry insights
              </button>
            </>
          )}
        </>
      )}
    </Card>
  );
}
