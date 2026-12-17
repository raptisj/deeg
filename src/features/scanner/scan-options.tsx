"use client";

import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { HostedUsage } from "../settings/hosted-usage";
import Link from "next/link";
import { allowance, preferences, providerStatus } from "@/lib/ai-settings";
import { request } from "@/lib/api";
import type { ScanChoice } from "@/lib/scans";

export const providerNames = { openai: "OpenAI", gemini: "Gemini" };

type Props = {
  busy: boolean;
  onScan: (choice: ScanChoice) => void;
};

export function ScanOptions({ busy, onScan }: Props) {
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
        <HostedUsage compact usage={usage} refresh={options.refetch} canUseKey={providers.some(p => p.byok)} />
      )}
      <Button
        disabled={busy || blocked}
        onClick={() => onScan({ provider: preferredProvider, expectedBillingMode: billingMode })}>
        Scan cover
      </Button>
    </>
  );
}
