"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import Link from "next/link";
import { allowance, preferences, providerStatus, type Provider } from "@/lib/ai-settings";
import { request } from "@/lib/api";
import type { ScanChoice } from "@/lib/scans";

export const providerNames = { openai: "OpenAI", gemini: "Gemini" };

type Props = {
  busy: boolean;
  onScan: (choice: ScanChoice) => void;
};

export function ScanOptions({ busy, onScan }: Props) {
  const [picked, setPicked] = useState<Provider>();
  const options = useQuery({
    queryKey: ["scan-options"],
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      const [settings, providers, usage] = await Promise.all([
        request("/api/settings", preferences, { signal }),
        request("/api/providers", providerStatus.array(), { signal }),
        request("/api/usage", allowance, { signal }),
      ]);
      return { settings, providers, usage };
    },
  });
  if (options.isPending) return <p role="status">Checking AI settings…</p>;
  if (options.isError) return (
    <p role="alert">
      Couldn’t load AI settings.{" "}
      <button className="underline" onClick={() => options.refetch()}>Try again</button>
    </p>
  );

  const { settings, providers, usage } = options.data;
  const { preferredProvider, billingMode } = settings;
  const available = providers.filter((p) =>
    billingMode === "hosted" ? p.hosted : p.byok && p.hasCredential,
  );
  if (!preferredProvider || !billingMode || !available.length) return (
    <Link className="block font-semibold underline" href="/settings">
      Choose an available AI provider in Settings to scan this cover
    </Link>
  );

  const selected = picked ?? preferredProvider;
  const valid = available.some((p) => p.provider === selected);
  const remaining = billingMode === "hosted" && usage.limit !== null
    ? Math.max(0, usage.limit - usage.used) : null;

  return (
    <>
      <fieldset disabled={busy} className="space-y-2">
        <legend className="font-semibold">AI provider for this cover</legend>
        <div className="flex flex-wrap justify-center gap-2 md:justify-start">
          {available.map(({ provider }) => (
            <label key={provider} className="flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 has-checked:bg-card">
              <input type="radio" name="scan-provider" className="size-4 accent-primary"
                checked={selected === provider} onChange={() => setPicked(provider)} />
              {providerNames[provider]}
            </label>
          ))}
        </div>
        {!valid && <p>Your default is unavailable. Select a provider for this cover.</p>}
        <p className="text-sm font-medium">
          {billingMode === "hosted" ? "Hosted" : "Your key"}
          {remaining !== null && ` · ${remaining} ${remaining === 1 ? "scan" : "scans"} left today`}
        </p>
      </fieldset>
      <p className="text-sm">
        {valid && `Scanning sends this cover to ${providerNames[selected]}. `}
        Deeg keeps no photo. Opening a scanned album automatically sends its metadata to your
        default AI provider for missing insights. Provider retention policies and usage charges may apply.
      </p>
      <button className="rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50"
        disabled={busy || !valid || remaining === 0}
        onClick={() => onScan({ provider: selected, expectedBillingMode: billingMode })}>
        Scan cover
      </button>
    </>
  );
}
