"use client";

import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createQueryClient, invalidateLibrary } from "@/lib/queries";

if (typeof window !== "undefined") {
  focusManager.setEventListener((notify) => {
    const refresh = () => notify();
    const events = ["focus", "visibilitychange", "pageshow"];
    for (const event of events) window.addEventListener(event, refresh);
    return () => {
      for (const event of events) window.removeEventListener(event, refresh);
    };
  });
}

const ScanCompleted = createContext<(() => void) | null>(null);

export function useScanCompleted() {
  const notify = useContext(ScanCompleted);
  if (!notify) throw new Error("Missing dashboard queries");
  return notify;
}

export function DashboardQueries({ owner, children }: { owner: string; children: ReactNode }) {
  const [client] = useState(createQueryClient);
  const channel = useRef<BroadcastChannel | null>(null);

  // A late confirmation can change an already-open History or dig in another
  // tab. Send only an invalidation signal, never scan details or photos.
  useEffect(() => {
    if (!("BroadcastChannel" in window)) return;
    const updates = new BroadcastChannel("deeg-scans-" + owner);
    channel.current = updates;
    updates.onmessage = event => {
      if (event.data !== "completed") return;
      window.dispatchEvent(new Event("deeg:scan-completed"));
      void invalidateLibrary(client, "scans");
      void client.invalidateQueries({ queryKey: ["scan-options"] });
    };
    return () => {
      channel.current = null;
      updates.close();
    };
  }, [client, owner]);

  function completed() {
    window.dispatchEvent(new Event("deeg:scan-completed"));
    void invalidateLibrary(client, "scans");
    channel.current?.postMessage("completed");
  }

  return (
    <QueryClientProvider client={client}>
      <ScanCompleted.Provider value={completed}>{children}</ScanCompleted.Provider>
    </QueryClientProvider>
  );
}
