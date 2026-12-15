"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, jsonBody, request } from "@/lib/api";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Card, CardContent } from "@/components/ui/card";
import {
  allowance,
  preferences,
  providerStatus,
  selection,
  type Provider,
} from "@/lib/ai-settings";

const labels = { openai: "OpenAI", gemini: "Google Gemini" };
function optionLabel(provider: Provider, mode: "hosted" | "byok") {
  return `${labels[provider]} · ${mode === "hosted" ? "Hosted" : "Your key"}`;
}

const errors: Record<string, string> = {
  INVALID_KEY: "Check the key and its access to the configured model.",
  KEY_REQUIRED: "Add a valid key for this provider first.",
  RATE_LIMIT: "Too many attempts. Try again later.",
  TIMEOUT: "The provider timed out. Try again later.",
  UNAUTHORIZED: "Your session expired. Please sign in again.",
};
const failure = "Couldn’t update AI settings. Please try again.";
const button =
  "rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50";

type Props = {
  providers: z.infer<typeof providerStatus>[];
  settings: z.infer<typeof preferences>;
  usage: z.infer<typeof allowance>;
};

type Change =
  | { action: "save" | "delete"; provider: Provider }
  | { action: "select"; provider: Provider; mode: "byok" | "hosted" };
const saved = z.object({
  provider: providerStatus.shape.provider,
  hasCredential: z.literal(true),
});

export function AISettings({ providers, settings, usage }: Props) {
  const router = useRouter();
  const [draft, setDraft] = useState<string>();
  const choices = providers.flatMap(({ provider, hosted, byok, hasCredential }) =>
    (["hosted", "byok"] as const)
      .filter((mode) => mode === "hosted" ? hosted : byok && hasCredential)
      .map((mode) => ({
        provider, mode, value: `${provider}-${mode}`,
        label: optionLabel(provider, mode),
      })),
  );
  const current = choices.find(({ provider, mode }) =>
    provider === settings.preferredProvider && mode === settings.billingMode,
  );
  const selected = choices.find(({ value }) => value === draft) ?? current;
  const client = useQueryClient();
  // Never put a personal key in mutation variables or results.
  const secret = useRef<string | null>(null);
  const change = useMutation({
    mutationFn: async (input: Change) => {
      const { provider } = input;
      if (input.action === "select") {
        await request("/api/settings", selection, {
          method: "PATCH",
          ...jsonBody({ preferredProvider: provider, billingMode: input.mode }),
        });
        return "Default provider saved.";
      }
      if (input.action === "delete") {
        await request("/api/providers/credentials/" + provider, z.undefined(), {
          method: "DELETE",
        });
        return "Key deleted.";
      }
      const body = jsonBody({ provider, apiKey: secret.current });
      secret.current = null;
      await request("/api/providers/credentials", saved, {
        method: "POST",
        ...body,
      });
      return "Key validated and saved.";
    },
    onSuccess: () => {
      router.refresh();
      return client.invalidateQueries({ queryKey: ["related"] });
    },
  });
  const busy = change.isPending;
  const notice = change.isError
    ? (change.error instanceof ApiError && errors[change.error.code]) || failure
    : change.data;

  function save(event: FormEvent<HTMLFormElement>, provider: Provider) {
    event.preventDefault();
    secret.current = String(
      new FormData(event.currentTarget).get("apiKey") ?? "",
    );
    event.currentTarget.reset();
    change.mutate({ action: "save", provider });
  }

  return (
    <Card className="mt-6">
      <CardContent className="space-y-5">
        <h2 className="text-xl font-bold">AI providers</h2>
        <div className="space-y-3 rounded-xl border bg-background p-4">
          <div className="flex flex-wrap items-center gap-2" aria-live="polite">
            <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold">
              Current default
            </span>
            <span className="font-semibold">
              {current?.label ?? (settings.preferredProvider && settings.billingMode
                ? `${optionLabel(settings.preferredProvider, settings.billingMode)} (unavailable)`
                : "No provider selected.")}
            </span>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-auto text-sm font-medium">
              Default provider
              <select
                className="mt-1 block w-full rounded-lg border bg-card p-3 text-base"
                value={selected?.value ?? ""}
                disabled={busy || !choices.length}
                onChange={(event) => {
                  change.reset();
                  setDraft(event.target.value);
                }}
              >
                <option value="" disabled>
                  {choices.length ? "Choose a provider" : "No providers available"}
                </option>
                {choices.map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <button
              className={button + " min-h-12"}
              disabled={busy || !selected || selected.value === current?.value}
              onClick={() => selected && change.mutate({
                action: "select", provider: selected.provider, mode: selected.mode,
              })}
            >
              Save default
            </button>
          </div>
          <p className="text-sm text-muted-foreground">
            This applies to scans and insights. You can switch providers for a
            single cover in Discover using the same billing mode.
          </p>
          {change.variables?.action === "select" && (
            <p role="status">{busy ? "Updating…" : notice}</p>
          )}
        </div>
        {usage.limit !== null && (
          <p>
            Hosted scans today: {usage.used} of {usage.limit}. Resets at
            midnight UTC. A shared spending limit also applies.
          </p>
        )}
        <h3 className="font-semibold">Personal API keys</h3>
        <p className="text-sm text-muted-foreground">
          Your key is encrypted on the server. Validation asks the provider for
          model details without generating content. Your provider bills your own
          key usage. Billing modes never switch automatically.
        </p>
        {providers.map(({ provider, hasCredential, byok, hosted }) => (
          <fieldset
            key={provider}
            disabled={busy}
            className="min-w-0 space-y-3 border-t pt-4"
          >
            <legend className="pr-3 font-semibold">{labels[provider]}</legend>
            <p className="text-sm">
              {hasCredential ? "Key saved" : "No key saved"}
            </p>
            {byok && (
              <form
                onSubmit={(event) => save(event, provider)}
                className="flex flex-wrap gap-2"
              >
                <input
                  type="password"
                  autoComplete="off"
                  name="apiKey"
                  required
                  maxLength={2048}
                  aria-label={labels[provider] + " API key"}
                  placeholder="API key"
                  className="min-w-0 flex-auto rounded-lg border p-2"
                />
                <button className={button}>
                  {hasCredential ? "Replace key" : "Validate and save"}
                </button>
              </form>
            )}
            {!byok && !hosted && (
              <p className="text-sm text-muted-foreground">
                Unavailable until configured on the server.
              </p>
            )}
            {hasCredential && (
              <button
                className="py-2 text-sm underline"
                onClick={() => change.mutate({ action: "delete", provider })}
              >
                Delete key
              </button>
            )}
          </fieldset>
        ))}
        {change.variables && change.variables.action !== "select" && (
          <p role="status">{busy ? "Updating…" : notice}</p>
        )}
      </CardContent>
    </Card>
  );
}
