"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useQuery } from "@tanstack/react-query";
import { HostedUsage } from "../settings/hosted-usage";
import { useState } from "react";
import Link from "next/link";
import { provider as providerSchema, allowance, preferences, providerStatus, type Provider } from "@/lib/ai-settings";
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
      <Button variant="link" size="auto" onClick={() => options.refetch()}>Try again</Button>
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
  const blocked = billingMode === "hosted" &&
    (!usage.hostedAvailable || usage.limit === null || usage.used >= usage.limit);

  return (
    <>
      <fieldset disabled={busy} className="space-y-2">
        <legend className="font-semibold">AI provider for this cover</legend>
        <RadioGroup
          aria-label="AI provider for this cover"
          name="scan-provider"
          value={selected}
          disabled={busy}
          onValueChange={(value) => setPicked(providerSchema.parse(value))}
          className="flex flex-wrap justify-center gap-2 md:justify-start"
        >
          {available.map(({ provider }) => (
            <Label key={provider} htmlFor={`scan-${provider}`}
              className="flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 has-aria-checked:bg-card">
              <RadioGroupItem id={`scan-${provider}`} value={provider} />
              {providerNames[provider]}
            </Label>
          ))}
        </RadioGroup>
        {!valid && <p>Your default is unavailable. Select a provider for this cover.</p>}
        {billingMode === "hosted" ? (
          <HostedUsage compact usage={usage} refresh={options.refetch} canUseKey={providers.some(p => p.byok)} />
        ) : <p className="text-sm font-medium">Your key</p>}
      </fieldset>
      <p className="text-sm">
        {valid && `Scanning sends this cover to ${providerNames[selected]}. `}
        Deeg keeps no photo. Opening a scanned album automatically sends its metadata to your
        default AI provider for missing insights. Provider retention policies and usage charges may apply.
      </p>
      <Button
        disabled={busy || !valid || blocked}
        onClick={() => onScan({ provider: selected, expectedBillingMode: billingMode })}>
        Scan cover
      </Button>
    </>
  );
}
