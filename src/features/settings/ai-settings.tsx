"use client";

import { useToast } from "@/components/ui/toast";
import { LoadingButton } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Check, ChevronDown } from "lucide-react";
import { Select } from "radix-ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, jsonBody, request } from "@/lib/api";
import { useRef, useState, type FormEvent } from "react";
import { useShowByok } from "./byok-visibility";
import { HostedUsage } from "./hosted-usage";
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
  KEY_REQUIRED: "Add a valid API key first.",
  RATE_LIMIT: "Too many attempts. Try again later.",
  TIMEOUT: "The request timed out. Try again later.",
  UNAUTHORIZED: "Your session expired. Please sign in again.",
};
const failure = "Couldn’t update AI settings. Please try again.";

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
  const showByok = useShowByok();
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
  const visibleChoices = showByok ? choices : choices.filter(({ mode }) => mode === "hosted");
  const selected = visibleChoices.find(({ value }) => value === (draft ?? current?.value));
  const toast = useToast();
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
    onError: () => toast("Settings weren’t saved.", "error"),
    onSuccess: (message) => {
      toast(message);
      router.refresh();
      return client.invalidateQueries({ queryKey: ["related"] });
    },
  });
  const busy = change.isPending;
  const notice = change.isError
    ? (change.error instanceof ApiError && errors[change.error.code]) || failure
    : null;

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
        <h2 className="text-xl font-bold">Providers</h2>
        <div className="space-y-3">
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
            <div className="w-full max-w-[300px] min-w-0 space-y-1">
              <Label htmlFor="default-provider" className="block text-sm font-medium">
                Default provider
              </Label>
              <Select.Root
                value={selected?.value ?? ""}
                disabled={busy || !visibleChoices.length}
                onValueChange={(value) => {
                  change.reset();
                  setDraft(value);
                }}
              >
                <Select.Trigger
                  id="default-provider"
                  className="flex h-12 w-full items-center justify-between gap-2 rounded-lg border bg-card px-3 text-left hover:border-primary/40 disabled:opacity-50 [&>span:first-child]:truncate"
                >
                  <Select.Value placeholder={visibleChoices.length ? "Choose a provider" : "No providers available"} />
                  <Select.Icon asChild>
                    <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                  </Select.Icon>
                </Select.Trigger>
                <Select.Portal>
                  <Select.Content
                    position="popper"
                    sideOffset={4}
                    className="z-50 max-h-[var(--radix-select-content-available-height)] w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border bg-card shadow-md"
                  >
                    <Select.Viewport className="p-1">
                      {visibleChoices.map(({ value, label }) => (
                        <Select.Item
                          key={value}
                          value={value}
                          className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-2 text-sm outline-none data-highlighted:bg-background data-[state=checked]:font-semibold"
                        >
                          <Select.ItemText>{label}</Select.ItemText>
                          <Select.ItemIndicator>
                            <Check className="size-4" />
                          </Select.ItemIndicator>
                        </Select.Item>
                      ))}
                    </Select.Viewport>
                  </Select.Content>
                </Select.Portal>
              </Select.Root>
            </div>
            <LoadingButton size="sm"
              loading={busy && change.variables.action === "select"}
              className="min-h-12"
              disabled={busy || !selected || selected.value === current?.value}
              onClick={() => selected && change.mutate({
                action: "select", provider: selected.provider, mode: selected.mode,
              })}
            >
              Save default
            </LoadingButton>
          </div>
          <p className="text-sm text-muted-foreground">
            This applies to scans and insights. Opening an album requests missing
            insights automatically. New hosted insights for an unscanned album
            use one daily scan. Personal key charges may apply.
          </p>
          {(busy || notice) && change.variables?.action === "select" && (
            <p role="status" className={busy ? "sr-only" : undefined}>{busy ? "Updating…" : notice}</p>
          )}
        </div>
        <HostedUsage usage={usage} refresh={router.refresh} canUseKey={providers.some(p => p.byok)} />
        {showByok && (
          <>
            <h3 id="personal-keys" className="scroll-mt-24 font-semibold">Personal API keys</h3>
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
                    <Input
                      type="password"
                      autoComplete="off"
                      name="apiKey"
                      required
                      maxLength={2048}
                      aria-label={labels[provider] + " API key"}
                      placeholder="API key"
                      className="min-w-0 flex-auto rounded-lg border p-2"
                    />
                    <LoadingButton
                      size="sm"
                      loading={busy && change.variables.action === "save" && change.variables.provider === provider}
                    >
                      {hasCredential ? "Replace key" : "Validate and save"}
                    </LoadingButton>
                  </form>
                )}
                {!byok && !hosted && (
                  <p className="text-sm text-muted-foreground">
                    Unavailable until configured on the server.
                  </p>
                )}
                {hasCredential && (
                  <LoadingButton variant="link" size="auto"
                    loading={busy && change.variables.action === "delete" && change.variables.provider === provider}
                    className="py-2 text-sm"
                    onClick={() => change.mutate({ action: "delete", provider })}
                  >
                    Delete key
                  </LoadingButton>
                )}
              </fieldset>
            ))}
            {(busy || notice) && change.variables && change.variables.action !== "select" && (
              <p role="status" className={busy ? "sr-only" : undefined}>{busy ? "Updating…" : notice}</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
