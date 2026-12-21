"use client";

import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { AudioLines, Check, Pencil, X } from "lucide-react";
import {
  interpretation,
  type Changes,
  type Interpretation,
} from "@/lib/insights";
import { ApiError, jsonBody, request } from "@/lib/api";

import { isHostedLimit, PersonalKeyLink } from "../settings/hosted-usage";
import { groups, InsightEditor } from "./insight-editor";
import { InsightTag } from "./insight-tag";

function TagList({ tags, label }: { tags: string[]; label: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <dd className="flex flex-wrap gap-2">
      {tags.map((tag, i) => (
        <span key={tag} className={i >= 3 && !expanded ? "hidden max-w-full md:inline-flex" : "inline-flex max-w-full"}>
          <InsightTag tag={tag} />
        </span>
      ))}
      {tags.length > 3 && (
        <button type="button" className="min-h-10 px-2 text-sm underline md:hidden" aria-expanded={expanded}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${label}`} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Less" : `+${tags.length - 3} more`}
        </button>
      )}
    </dd>
  );
}

function InsightDisplay({ data, source }: { data: Interpretation; source: string }) {
  const saved = data.savedTags;
  const overflow = saved ? groups.reduce(
    (total, [field]) => total + Math.max(0, saved[field].length - 5), 0
  ) : 0;
  return (
    <>
      <p className="text-lg leading-snug">{data.summary}</p>
      <dl className="mt-4 space-y-4">
        {groups.map(([field, label]) => {
          if (!data[field].length) return null;
          return (
            <div key={field}>
              <dt className="mb-1.5 font-semibold">
                <span>{label}</span>
                {field === "genres" && data.genreSource && (
                  <span className="ml-2 text-sm font-normal text-muted-foreground">
                    {data.genreSource === "musicbrainz" ? (
                      <>
                        <a href={source} className="underline" target="_blank" rel="noopener noreferrer">
                          MusicBrainz community
                        </a>{" · "}
                        <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/" className="underline"
                          target="_blank" rel="noopener noreferrer">CC BY-NC-SA 3.0</a>
                      </>
                    ) : data.genreSource === "personal" ? "Your selection" : data.provider === "openai" ? "OpenAI" : "Gemini"}
                  </span>
                )}
              </dt>
              <TagList tags={data[field]} label={label} />
            </div>
          );
        })}
        {data.context && (
          <div>
            <dt className="font-semibold">Context</dt>
            <dd>{data.context}</dd>
          </div>
        )}
      </dl>
      {saved && (
        <details className="mt-3 text-sm text-muted-foreground">
          <summary className="cursor-pointer">All saved tags{overflow ? ` (${overflow} beyond the limit)` : ""}</summary>
          {groups.map(([field, label]) => saved[field].length > 0 && (
            <p className="wrap-anywhere" key={field}>{label} · {saved[field].join(", ")}</p>
          ))}
        </details>
      )}
      {data.aiClassification && (
        <details className="mt-3 text-sm text-muted-foreground">
          <summary className="cursor-pointer">Original AI genres</summary>
          <p>Genres · {data.aiClassification.genres.join(", ") || "None"}</p>
          <p>Subgenres · {data.aiClassification.subgenres.join(", ") || "None"}</p>
        </details>
      )}
    </>
  );
}

export function AlbumInsights({
  albumId,
  source,
  initial,
}: {
  albumId: string;
  source: string;
  initial: Interpretation | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const client = useQueryClient();
  const key = useRef<string | null>("automatic");
  const started = useRef(false);
  const [data, setData] = useState(initial);
  const formId = useId();
  const [validationError, setValidationError] = useState("");
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!data?.genreSource || editing) return;
    const refresh = () => router.refresh();
    window.addEventListener("deeg:scan-completed", refresh);
    return () => window.removeEventListener("deeg:scan-completed", refresh);
  }, [data?.genreSource, editing, router]);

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
    mutationFn: (personal: Changes | null): Promise<Interpretation> =>
      request(`/api/albums/${albumId}/insights`, interpretation, {
        method: "PATCH",
        ...jsonBody({
          revision: data?.revision,
          ...(personal ? { changes: personal } : { personal: null }),
        }),
      }),
    onSuccess: (result, personal) => {
      toast(personal ? "Changes saved." : "Original insights restored.");
      return saved(result);
    },
    onError: () => toast("Couldn’t update insights.", "error"),
  });

  function generationError() {
    if (generate.error instanceof ApiError) {
      if (generate.error.code === "DUPLICATE_REQUEST") {
        return "A previous request hasn’t returned a saved result.";
      }
      return generate.error.message;
    }
    if (generate.isError)
      return "Couldn’t confirm the result. Retry to check the same request.";
    return "";
  }

  function renderEditActions() {
    if (!editing) {
      return (
        <Button
          variant="action"
          size="auto"
          key="edit"
          type="button"
          disabled={edit.isPending}
          onClick={() => setEditing(true)}
          className="min-h-11 min-w-11 justify-center"
        >
          <Pencil size={16} aria-hidden />
          <span className="max-md:sr-only">Edit</span>
        </Button>
      );
    }
    return (
      <>
        <Button
          variant="action"
          size="auto"
          key="save"
          type="submit"
          form={formId}
          disabled={edit.isPending}
        >
          <Check size={16} aria-hidden />
          {edit.isPending ? "Saving…" : "Save changes"}
        </Button>
        <Button
          variant="action"
          size="auto"
          type="button"
          disabled={edit.isPending}
          onClick={() => {
            edit.reset();
            setValidationError("");
            setEditing(false);
          }}
        >
          <X size={16} aria-hidden />
          Cancel
        </Button>
      </>
    );
  }

  function renderInsights() {
    if (!data) {
      const error = generationError();
      return (
        <>
          <p role="status">
            {error
              ? error + " Your verified album is still saved."
              : "Preparing the sound description…"}
          </p>
          {generate.error instanceof ApiError &&
          isHostedLimit(generate.error.code) ? (
            <PersonalKeyLink />
          ) : (
            error && (
              <>
                <p className="text-sm text-muted-foreground">
                  Retrying may incur charges under your{" "}
                  <Link className="underline" href="/settings">
                    AI settings
                  </Link>
                  .
                </p>
                <Button
                  type="button"
                  onClick={() => generate.mutate(undefined, {
                    onSuccess: () => toast("Album insights ready."),
                    onError: () => toast("Couldn’t generate insights.", "error"),
                  })}
                  className="self-start"
                >
                  Retry insights
                </Button>
              </>
            )
          )}
        </>
      );
    }
    if (editing) {
      return (
        <InsightEditor
          formId={formId}
          data={data}
          busy={edit.isPending}
          setError={setValidationError}
          onSave={edit.mutate}
        />
      );
    }
    return (
      <>
        <InsightDisplay data={data} source={source} />
        {data.original && (
          <div className="border-t pt-3">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="link"
                  size="auto"
                  disabled={edit.isPending}
                  className="py-2"
                >
                  Restore original insights
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogTitle className="text-xl font-bold">
                  Restore original insights?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  Your personal changes will be removed.
                </AlertDialogDescription>
                <div className="flex flex-wrap justify-end gap-2">
                  <AlertDialogCancel asChild>
                    <Button variant="outline" size="sm">
                      Cancel
                    </Button>
                  </AlertDialogCancel>
                  <AlertDialogAction asChild>
                    <Button size="sm" onClick={() => edit.mutate(null)}>
                      Restore original
                    </Button>
                  </AlertDialogAction>
                </div>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}
      </>
    );
  }

  return (
    <section className="flex flex-col gap-2 border-t wrap-anywhere">
      <div className="sticky top-0 z-[1] bg-background pt-2 pb-1">
        <div className="flex flex-wrap items-center justify-between gap-1 md:gap-2">
          <h2 className="flex min-h-11 items-center gap-2 text-xl font-bold">
            <AudioLines className="text-accent" aria-hidden />
            About the sound
          </h2>
          {data && (
            <div
              className={`flex flex-wrap items-center gap-4 ${editing ? "basis-full md:basis-auto" : ""}`}
            >
              {renderEditActions()}
            </div>
          )}
        </div>
        {validationError && (
          <p className="mt-2 text-sm" role="alert">
            {validationError}
          </p>
        )}
        {edit.isError && (
          <p className="mt-2 text-sm" role="alert">
            {edit.error instanceof ApiError
              ? edit.error.message
              : "Couldn’t save your changes. Check your connection."}
          </p>
        )}
      </div>
      {renderInsights()}
    </section>
  );
}
