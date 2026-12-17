"use client";

import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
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
  type InsightContent,
  type Interpretation,
} from "@/lib/insights";
import { ApiError, jsonBody, request } from "@/lib/api";

import { isHostedLimit, PersonalKeyLink } from "../settings/hosted-usage";
import { groups, InsightEditor } from "./insight-editor";
import { InsightTag } from "./insight-tag";

function InsightDisplay({ data }: { data: InsightContent }) {
  return (
    <>
      <p className="text-lg leading-snug">{data.summary}</p>
      <dl className="mt-4 space-y-4">
        {groups.map(([field, label]) => {
          if (!data[field].length) return null;
          return (
            <div key={field}>
              <dt className="mb-1.5 font-semibold">{label}</dt>
              <dd className="flex flex-wrap gap-2">
                {Array.from(new Set(data[field])).map((tag) => (
                  <InsightTag key={tag} tag={tag} />
                ))}
              </dd>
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
  const toast = useToast();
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
        <InsightDisplay data={data} />
        {data.original && (
          <Collapsible className="space-y-4 border-t pt-3">
            <CollapsibleTrigger className="font-medium">
              View original AI interpretation
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-4">
              <InsightDisplay data={data.original} />
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="link"
                    size="auto"
                    disabled={edit.isPending}
                    className="py-2"
                  >
                    Restore original
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogTitle className="text-xl font-bold">
                    Restore the original AI interpretation?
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
            </CollapsibleContent>
          </Collapsible>
        )}
      </>
    );
  }

  return (
    <section className="flex flex-col gap-2 border-t wrap-anywhere">
      <div className="sticky top-0 z-[1] bg-background pt-2 pb-1">
        <div className="flex flex-wrap items-center justify-between gap-1 md:gap-2">
          <h2 className="flex min-h-11 items-center gap-2 text-xl font-bold">
            <span title="AI interpretation">
              <AudioLines className="text-accent" aria-hidden />
            </span>
            {data?.original ? "Your interpretation" : "About the sound"}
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
      {data?.original && (
        <p className="text-sm text-muted-foreground">
          Edited by you from the original AI interpretation.
        </p>
      )}
      {renderInsights()}
    </section>
  );
}
