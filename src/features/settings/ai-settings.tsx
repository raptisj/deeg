"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Card, CardContent } from "@/components/ui/card";
import { allowance, preferences, providerStatus, type Provider } from "@/lib/ai-settings";

const labels = { openai: "OpenAI", gemini: "Google Gemini" };
const errors: Record<string, string> = {
  INVALID_KEY: "Check the key and its access to the configured model.",
  KEY_REQUIRED: "Add a valid key for this provider first.",
  RATE_LIMIT: "Too many attempts. Try again later.",
  TIMEOUT: "The provider timed out. Try again later.",
  UNAUTHORIZED: "Your session expired. Please sign in again.",
};
const failure = "Couldn’t update AI settings. Please try again.";
const button = "rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50";

type Props = {
  providers: z.infer<typeof providerStatus>[];
  settings: z.infer<typeof preferences>;
  usage: z.infer<typeof allowance>;
};

export function AISettings({ providers, settings, usage }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const active = providers.find((item) => item.provider === settings.preferredProvider);
  const available = active && (settings.billingMode === "byok" ? active.byok && active.hasCredential : active.hosted);

  async function update(url: string, method: string, success: string, data?: object) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(url, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
      if (!response.ok) {
        const result = z.object({ error: z.object({ code: z.string() }) }).safeParse(await response.json());
        setNotice(errors[result.data?.error.code ?? ""] ?? failure);
        return;
      }
      setNotice(success);
      router.refresh();
    } catch {
      setNotice(failure);
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>, provider: Provider) {
    event.preventDefault();
    const apiKey = new FormData(event.currentTarget).get("apiKey");
    event.currentTarget.reset();
    void update("/api/providers/credentials", "POST", "Key validated and saved.", { provider, apiKey });
  }

  return (
    <Card className="mt-6">
      <CardContent className="space-y-5">
        <h2 className="text-xl font-bold">AI providers</h2>
        <p>{active && settings.billingMode
          ? `Selected: ${labels[active.provider]} · ${settings.billingMode === "byok" ? "Your key" : "Hosted"}${available ? "" : " (unavailable)"}`
          : "No provider selected."}</p>
        <p className="text-sm text-muted-foreground">
          Your key is encrypted on the server. Validation asks the provider for model details without generating content.
          Your provider bills your own key usage. Billing modes never switch automatically.
        </p>
        {usage.limit !== null && <p>Hosted scans today: {usage.used} of {usage.limit}. Resets at midnight UTC. A shared spending limit also applies.</p>}
        {providers.map(({ provider, hasCredential, byok, hosted }) => (
          <fieldset key={provider} disabled={busy} className="min-w-0 space-y-3 border-t pt-4">
            <legend className="pr-3 font-semibold">{labels[provider]}</legend>
            <p className="text-sm">{hasCredential ? "Key saved" : "No key saved"}</p>
            {byok && (
              <form onSubmit={(event) => save(event, provider)} className="flex flex-wrap gap-2">
                <input type="password" autoComplete="off" name="apiKey" required maxLength={2048}
                  aria-label={labels[provider] + " API key"} placeholder="API key"
                  className="min-w-0 flex-auto rounded-lg border p-2" />
                <button className={button}>{hasCredential ? "Replace key" : "Validate and save"}</button>
              </form>
            )}
            {!byok && !hosted && <p className="text-sm text-muted-foreground">Unavailable until configured on the server.</p>}
            <div className="flex flex-wrap gap-3">
              {(["byok", "hosted"] as const).map((mode) =>
                (mode === "byok" ? byok && hasCredential : hosted) && (
                  <button key={mode} className={button}
                    aria-pressed={settings.preferredProvider === provider && settings.billingMode === mode}
                    onClick={() => update("/api/settings", "PATCH", "Preference saved.", {
                      preferredProvider: provider, billingMode: mode,
                    })}>{mode === "byok" ? "Use my key" : "Use hosted"}</button>
                ))}
              {hasCredential && <button className="py-2 text-sm underline"
                onClick={() => update("/api/providers/credentials/" + provider, "DELETE", "Key deleted.")}>Delete key</button>}
            </div>
          </fieldset>
        ))}
        <p role="status">{busy ? "Updating…" : notice}</p>
      </CardContent>
    </Card>
  );
}
