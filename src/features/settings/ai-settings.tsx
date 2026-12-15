"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, jsonBody, request } from "@/lib/api";
import { useRef, type FormEvent } from "react";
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
  const active = providers.find(
    (item) => item.provider === settings.preferredProvider,
  );
  const available =
    active &&
    (settings.billingMode === "byok"
      ? active.byok && active.hasCredential
      : active.hosted);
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
        return "Preference saved.";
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
        <p>
          {active && settings.billingMode
            ? `Selected: ${labels[active.provider]} · ${settings.billingMode === "byok" ? "Your key" : "Hosted"}${available ? "" : " (unavailable)"}`
            : "No provider selected."}
        </p>
        <p className="text-sm text-muted-foreground">
          Your key is encrypted on the server. Validation asks the provider for
          model details without generating content. Your provider bills your own
          key usage. Billing modes never switch automatically.
        </p>
        {usage.limit !== null && (
          <p>
            Hosted scans today: {usage.used} of {usage.limit}. Resets at
            midnight UTC. A shared spending limit also applies.
          </p>
        )}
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
            <div className="flex flex-wrap gap-3">
              {(["byok", "hosted"] as const).map(
                (mode) =>
                  (mode === "byok" ? byok && hasCredential : hosted) && (
                    <button
                      key={mode}
                      className={button}
                      aria-pressed={
                        settings.preferredProvider === provider &&
                        settings.billingMode === mode
                      }
                      onClick={() =>
                        change.mutate({ action: "select", provider, mode })
                      }
                    >
                      {mode === "byok" ? "Use my key" : "Use hosted"}
                    </button>
                  ),
              )}
              {hasCredential && (
                <button
                  className="py-2 text-sm underline"
                  onClick={() => change.mutate({ action: "delete", provider })}
                >
                  Delete key
                </button>
              )}
            </div>
          </fieldset>
        ))}
        <p role="status">{busy ? "Updating…" : notice}</p>
      </CardContent>
    </Card>
  );
}
