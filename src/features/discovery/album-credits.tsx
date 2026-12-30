"use client";

import { CreditDetails } from "./credit-details";
import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { creditView, type CreditView } from "@/lib/credits";
import { jsonBody, request } from "@/lib/api";

export function AlbumCredits({ albumId, initial }: { albumId: string; initial: CreditView }) {
  const started = useRef(false);
  const client = useQueryClient();
  const { mutate, data, isError } = useMutation({
    mutationFn: () => request("/api/albums/" + albumId + "/credits", creditView,
      { method: "POST", ...jsonBody({}) }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["related"] }),
  });
  useEffect(() => {
    if (!initial.refresh) return;
    function load() {
      if (started.current || document.visibilityState !== "visible") return;
      started.current = true;
      mutate();
    }
    load();
    document.addEventListener("visibilitychange", load);
    return () => document.removeEventListener("visibilitychange", load);
  }, [initial.refresh, mutate]);

  const { details, stale } = data ?? initial;
  return details ? <CreditDetails details={details} stale={stale || isError} /> : null;
}
