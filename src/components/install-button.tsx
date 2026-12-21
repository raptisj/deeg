"use client";

import { Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type InstallPrompt = Event & { prompt(): Promise<unknown> };

export function InstallButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const promptRef = useRef<InstallPrompt | null>(null);
  const [showInstall, setShowInstall] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const update = () => setShowInstall(!standalone.matches && !("standalone" in navigator && navigator.standalone));
    const capture = (event: Event) => {
      if (!("prompt" in event) || typeof event.prompt !== "function") return;
      event.preventDefault();
      promptRef.current = event as InstallPrompt;
    };
    const installed = () => {
      promptRef.current = null;
      setShowInstall(false);
    };
    update();
    standalone.addEventListener("change", update);
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", installed);
    return () => {
      standalone.removeEventListener("change", update);
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  if (!showInstall) return null;

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <button
          type="button"
          title="Install deeg"
          aria-label="Install deeg"
          className={cn("rounded-full border p-3 hover:bg-black/5", className)}
          onClick={async (event) => {
            const request = promptRef.current;
            if (!request) return;
            event.preventDefault();
            promptRef.current = null;
            try {
              await request.prompt();
            } catch {
              setOpen(true);
            }
          }}
        >
          <Download aria-hidden size={20} />
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle className="text-xl font-bold">Install deeg</AlertDialogTitle>
        <AlertDialogDescription asChild>
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>On iPhone or iPad, open deeg in Safari. Tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Turn on <strong>Open as Web App</strong> if shown and tap <strong>Add</strong>.</p>
            <p>On other devices, look for <strong>Install app</strong> or <strong>Add to Home Screen</strong> in your browser menu. If neither appears, try Chrome or Edge.</p>
          </div>
        </AlertDialogDescription>
        <AlertDialogCancel asChild><Button>Close</Button></AlertDialogCancel>
      </AlertDialogContent>
    </AlertDialog>
  );
}
