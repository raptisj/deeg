"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { useScanCompleted } from "@/components/dashboard-queries";
import { Button } from "@/components/ui/button";
import { request, jsonBody } from "@/lib/api";
import type { AlbumDetails } from "@/lib/scans";
import { AlbumDetailsForm } from "./album-details-form";

export function ProvisionalAlbum({ id, details, hasInsights, children }: {
  id: string; details: AlbumDetails; hasInsights: boolean; children: ReactNode;
}) {
  const router = useRouter();
  const changed = useScanCompleted();
  const [editing, setEditing] = useState(false);
  const started = useRef(false);
  const check = useMutation({
    mutationFn: (edit?: AlbumDetails) => request("/api/albums/" + id + "/verify",
      z.object({ albumId: z.uuid() }), { method: "POST", ...jsonBody(edit ? { details: edit } : {}) }),
    onSuccess: ({ albumId }, edit) => {
      if (edit || albumId !== id) changed();
      setEditing(false);
      if (albumId !== id) router.replace("/albums/" + albumId);
      else if (edit) router.refresh();
    },
  });
  const run = check.mutate;
  useEffect(() => {
    function visible() {
      if (started.current || document.visibilityState !== "visible") return;
      started.current = true;
      run(undefined);
    }
    visible();
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, [run]);
  const checking = check.isIdle || check.isPending || (check.data && check.data.albumId !== id);
  return (
    <>
      <div className="mb-5 space-y-2 rounded-xl border p-3">
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">Unverified</summary>
          <p className="mt-2">These details come from your scan and corrections. We’ll check for a catalog match on later visits. Sound descriptions and tags may be uncertain.</p>
        </details>
        {editing ? (
          <fieldset disabled={check.isPending}>
            <AlbumDetailsForm initial={details} save={run} label="Save details" cancel={() => setEditing(false)} />
            {check.isError && <p role="alert">Couldn’t confirm the update. Reload to check your changes.</p>}
          </fieldset>
        ) : (
          <Button variant="link" size="auto" disabled={!!checking} onClick={() => setEditing(true)}>Edit details</Button>
        )}
      </div>
      {checking && !hasInsights ? <p role="status">Checking album details…</p> : children}
    </>
  );
}
