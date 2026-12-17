"use client";

import { useShowByok } from "./byok-visibility";
import { Progress } from "@/components/ui/progress";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { z } from "zod";
import type { allowance } from "@/lib/ai-settings";

export function isHostedLimit(code?: string) {
  return (
    code === "QUOTA" ||
    code === "HOSTED_UNAVAILABLE" ||
    code === "AI_QUOTA" ||
    code === "AI_HOSTED_UNAVAILABLE"
  );
}

export function PersonalKeyLink() {
  if (!useShowByok()) return null;
  return (
    <Link
      href="/settings#personal-keys"
      className="block text-sm font-semibold underline"
    >
      Use your own API key in Settings
    </Link>
  );
}

function ResetTime({
  resetAt,
  refresh,
}: {
  resetAt: string;
  refresh: () => void;
}) {
  const [minutes, setMinutes] = useState<number>();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      const ms = Date.parse(resetAt) - Date.now();
      if (ms <= 0) {
        setMinutes(0);
        refresh();
        return;
      }
      setMinutes(Math.ceil(ms / 60000));
      timer = setTimeout(tick, Math.min(ms, 60000));
    }
    tick();
    return () => clearTimeout(timer);
  }, [resetAt, refresh]);

  if (minutes === 0) return <span>Refreshing today’s allowance…</span>;
  return (
    <span>
      Resets at midnight UTC
      {minutes && ` (in ${Math.floor(minutes / 60)}h ${minutes % 60}m)`}.
    </span>
  );
}

type Props = {
  usage: z.infer<typeof allowance>;
  refresh: () => void;
  compact?: boolean;
  canUseKey: boolean;
};

export function HostedUsage({ usage, refresh, compact, canUseKey }: Props) {
  const showByok = useShowByok();
  const { limit, used, hostedAvailable, resetAt } = usage;
  if (limit === null) return null;
  const left = Math.max(0, limit - used);
  const blocked = left === 0 || !hostedAvailable;
  const low = used > 0 && left <= 2 && !blocked;

  function usageMessage() {
    if (left === 0) return "You’ve reached your daily hosted scan limit.";
    if (!hostedAvailable) {
      return "Hosted AI is temporarily unavailable. Try again after midnight UTC.";
    }

    const remaining = `${left} ${left === 1 ? "scan" : "scans"} left today`;
    if (low) return `Only ${remaining} in your daily allowance.`;
    if (compact) return `Hosted · ${remaining}`;
    return remaining;
  }

  return (
    <div className={compact
      ? "space-y-2 rounded-xl border bg-background p-4 text-sm"
      : "space-y-2 border-t pt-5 text-sm"
    }>
      {!compact && (
        <>
          <div className="flex items-center justify-between gap-2 font-semibold">
            <span>Your daily scans</span>
            <span className="tabular-nums">
              {used} / {limit}
            </span>
          </div>
          <Progress
            aria-label="Hosted scans used today"
            value={Math.min(used, limit)}
            max={limit}
          />
        </>
      )}
      <p role="status" className={low ? "font-bold" : "font-medium"}>
        {usageMessage()}
      </p>
      <p className="text-muted-foreground">
        <ResetTime resetAt={resetAt} refresh={refresh} />
      </p>
      {blocked &&
        showByok &&
        canUseKey &&
        (compact ? (
          <PersonalKeyLink />
        ) : (
          <p>
            Save a personal API key below, then select “Your key” as your
            default.
          </p>
        ))}
    </div>
  );
}
