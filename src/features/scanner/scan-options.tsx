"use client";

import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { HostedUsage } from "../settings/hosted-usage";
import type { ReactNode } from "react";
import Link from "next/link";
import { allowance, preferences, providerStatus } from "@/lib/ai-settings";
import { request } from "@/lib/api";
import type { ScanChoice } from "@/lib/scans";

export async function loadOptions(signal: AbortSignal, owner?: string) {
  const options = { signal, headers: owner ? { "X-Expected-Account": owner } : undefined };
  const [settings, providers, usage] = await Promise.all([
    request("/api/settings", preferences, options),
    request("/api/providers", providerStatus.array(), options),
    request("/api/usage", allowance, options),
  ]);
  return { settings, providers, usage };
}

export function eligibility(data?: Awaited<ReturnType<typeof loadOptions>>) {
  const { preferredProvider, billingMode } = data?.settings ?? {};
  const provider = data?.providers.find(p => p.provider === preferredProvider);
  const available = billingMode === "hosted" ? provider?.hosted : provider?.byok && provider.hasCredential;
  const choice = preferredProvider && billingMode && available
    ? { provider: preferredProvider, expectedBillingMode: billingMode } : undefined;
  const left = data?.usage.hostedAvailable ? Math.max(0, (data.usage.limit ?? 0) - data.usage.used) : 0;
  return { choice, capacity: billingMode === "byok" ? Infinity : left };
}

export function useScanOptions(source: "scanner" | "review" = "scanner") {
  return useQuery({
    queryKey: ["scan-options"],
    // Review can reuse the picker snapshot. A fresh account and allowance
    // check runs separately before each saved upload.
    refetchOnMount: source === "scanner",
    queryFn: ({ signal }) => loadOptions(signal),
  });
}

export function PhotoPicker({ children }: { children: ReactNode }) {
  const options = useScanOptions();
  const data = options.data;
  const hosted = data?.settings.billingMode === "hosted";
  const exhausted = hosted && data.usage.limit !== null && data.usage.used >= data.usage.limit;

  return (
    <fieldset
      className="flex min-w-0 flex-wrap justify-center gap-3 md:justify-start [&>button]:w-48 [&>button]:justify-center"
    >
      {children}
      {exhausted && <p className="w-full text-sm">You can still save photos. They expire after 24 hours.</p>}
      {hosted && (
        <HostedUsage
          variant="picker"
          usage={data.usage}
          refresh={options.refetch}
          canUseKey={data.providers.some(p => p.byok)}
        />
      )}
    </fieldset>
  );
}

type Props = {
  busy: boolean;
  retry: boolean;
  onScan: (choice: ScanChoice) => void;
};

export function ScanOptions({ busy, retry, onScan }: Props) {
  const options = useScanOptions();
  if (options.isPending) return <p role="status">Checking scan settings…</p>;
  if (options.isError) return (
    <p role="alert">
      Couldn’t load scan settings.{" "}
      <Button variant="link" size="auto" onClick={() => options.refetch()}>Try again</Button>
    </p>
  );

  const { providers, usage } = options.data;
  const { choice, capacity } = eligibility(options.data);
  if (!choice) return (
    <Link className="block font-semibold underline" href="/settings">
      Choose an available provider in Settings to scan this cover
    </Link>
  );

  return (
    <>
      {choice.expectedBillingMode === "hosted" && (
        <HostedUsage
          variant="preview"
          usage={usage}
          refresh={options.refetch}
          canUseKey={providers.some(p => p.byok)}
        />
      )}
      <Button
        disabled={busy || !capacity}
        onClick={() => onScan(choice)}>
        {retry ? "Retry scan" : "Scan cover"}
      </Button>
    </>
  );
}
