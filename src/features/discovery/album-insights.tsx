"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { interpretation, type Interpretation } from "@/lib/insights";
import { ApiError, jsonBody, request } from "@/lib/api";

const groups = [
  ["genres", "Genres"],
  ["subgenres", "Subgenres"],
  ["moods", "Moods"],
  ["characteristics", "Musical characteristics"],
  ["instrumentation", "Instrumentation"],
] as const;

export function AlbumInsights({
  albumId,
  initial,
}: {
  albumId: string;
  initial: Interpretation | null;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const key = useRef<string | null>(null);
  const generate = useMutation({
    mutationFn: () => {
      key.current ??= crypto.randomUUID();
      return request(`/api/albums/${albumId}/insights`, interpretation, {
        method: "POST",
        ...jsonBody({}, key.current),
      });
    },
    onSuccess: () => {
      router.refresh();
      return client.invalidateQueries({ queryKey: ["related"] });
    },
    onError: (error) => {
      // Preserve the key when transport failed and dispatch is uncertain.
      if (error instanceof ApiError) key.current = null;
    },
  });
  const data = generate.data ?? initial;
  const error =
    generate.error instanceof ApiError
      ? generate.error.message
      : generate.isError
        ? "Couldn’t confirm the result. Retry to check the same request."
        : "";

  return (
    <Card className="gap-4 px-6 wrap-anywhere">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-bold">
          <Sparkles size={20} aria-hidden />
          AI interpretation
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Based on album metadata. No audio was analyzed.
        </p>
      </div>
      {data ? (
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
          <p className="border-t pt-4 text-sm text-muted-foreground">
            {data.provider === "openai" ? "OpenAI" : "Gemini"} · {data.model} ·{" "}
            {data.promptVersion} · {data.createdAt.slice(0, 10)}
          </p>
        </>
      ) : (
        <>
          <p>
            Generate a description of the sound, moods and instruments. This
            sends verified metadata to your selected provider and may incur
            charges under your{" "}
            <Link className="underline" href="/settings">
              AI settings
            </Link>
            .
          </p>
          <p role="status">
            {generate.isPending
              ? "Generating insights…"
              : error
                ? error + " Your verified album is still saved."
                : "No insights yet."}
          </p>
          <button
            type="button"
            disabled={generate.isPending}
            onClick={() => generate.mutate()}
            className="self-start rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50"
          >
            {error ? "Retry insights" : "Generate insights"}
          </button>
        </>
      )}
    </Card>
  );
}
