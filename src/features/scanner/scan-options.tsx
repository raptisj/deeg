"use client";

import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { HostedUsage } from "../settings/hosted-usage";
import type { ReactNode } from "react";
import Link from "next/link";
import { allowance, preferences, providerStatus } from "@/lib/ai-settings";
import { request } from "@/lib/api";
import type { ScanChoice } from "@/lib/scans";

function useScanOptions() {
  return useQuery({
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
}

export function PhotoPicker({ children }: { children: ReactNode }) {
  const options = useScanOptions();
  const data = options.data;
  const hosted = data?.settings.billingMode === "hosted";
  const exhausted = hosted && data.usage.limit !== null && data.usage.used >= data.usage.limit;

  return (
    <fieldset
      className="flex min-w-0 flex-wrap justify-center gap-3 md:justify-start [&>button]:w-48 [&>button]:justify-center"
      disabled={exhausted}
    >
      {children}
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
  if (options.isPending) return <p role="status">Checking AI settings…</p>;
  if (options.isError) return (
    <p role="alert">
      Couldn’t load AI settings.{" "}
      <Button variant="link" size="auto" onClick={() => options.refetch()}>Try again</Button>
    </p>
  );

  const { settings, providers, usage } = options.data;
  const { preferredProvider, billingMode } = settings;
  const selected = providers.find((p) => p.provider === preferredProvider);
  const available = billingMode === "hosted"
    ? selected?.hosted
    : selected?.byok && selected.hasCredential;
  if (!preferredProvider || !billingMode || !available) return (
    <Link className="block font-semibold underline" href="/settings">
      Choose an available AI provider in Settings to scan this cover
    </Link>
  );

  const blocked = billingMode === "hosted" &&
    (!usage.hostedAvailable || usage.limit === null || usage.used >= usage.limit);

  return (
    <>
      {billingMode === "hosted" && (
        <HostedUsage
          variant="preview"
          usage={usage}
          refresh={options.refetch}
          canUseKey={providers.some(p => p.byok)}
        />
      )}
      <Button
        disabled={busy || blocked}
        onClick={() => onScan({ provider: preferredProvider, expectedBillingMode: billingMode })}>
        {retry ? "Retry scan" : "Scan cover"}
      </Button>
    </>
  );
}
