"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { useScanCompleted } from "@/components/dashboard-queries";
import { request, jsonBody } from "@/lib/api";

export function ProvisionalAlbum({ id, updatedAt, hasInsights, children }: {
  id: string; updatedAt: Date; hasInsights: boolean; children: ReactNode;
}) {
  const router = useRouter();
  const changed = useScanCompleted();
  const started = useRef(false);
  const check = useMutation({
    mutationFn: () => request("/api/albums/" + id + "/verify",
      z.object({ albumId: z.uuid() }), { method: "POST", ...jsonBody({}) }),
    onSuccess: ({ albumId }) => {
      if (albumId === id) return;
      changed();
      router.replace("/albums/" + albumId);
    },
  });
  const run = check.mutate;
  useEffect(() => {
    function visible() {
      if (started.current || document.visibilityState !== "visible") return;
      started.current = true;
      run();
    }
    visible();
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, [run]);
  const checking = check.isIdle || check.isPending || (check.data && check.data.albumId !== id);
  return (
    <>
      <div className="mb-5 space-y-2 rounded-xl border p-3 text-sm">
        <h2 className="font-semibold">Unverified</h2>
        <p>These details come from your scan and corrections. We’ll check for a catalog match on later visits.</p>
        <p className="text-muted-foreground">
          Last updated{" "}
          <time dateTime={updatedAt.toISOString()}>
            {check.isIdle ? updatedAt.toUTCString() : updatedAt.toLocaleString(undefined, {
              dateStyle: "medium", timeStyle: "short",
            })}
          </time>
        </p>
      </div>
      {checking && !hasInsights ? <p role="status">Checking album details…</p> : children}
    </>
  );
}
