"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ShareLink({ url, label }: { url: string; label: string }) {
  const [message, setMessage] = useState("");
  async function share() {
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setMessage("Link copied");
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setMessage(url);
    }
  }
  return <div className="flex flex-wrap items-center gap-3">
    <Button variant="action" size="auto" onClick={share}>
      <Share2 size={16} aria-hidden /> {label}
    </Button>
    <span role="status" className="text-sm wrap-anywhere select-all">{message}</span>
  </div>;
}
