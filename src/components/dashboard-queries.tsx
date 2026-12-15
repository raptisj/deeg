"use client";

import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { createQueryClient } from "@/lib/queries";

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

export function DashboardQueries({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
