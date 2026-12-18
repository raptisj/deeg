"use client";

import { CircleAlert, CircleCheck, X } from "lucide-react";
import { Toast } from "radix-ui";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type ToastAction = { label: string; altText: string; onClick: () => void };
type Notify = (message: string, tone?: "success" | "error", action?: ToastAction) => void;
const ToastContext = createContext<Notify | null>(null);

export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error("Missing ToastProvider");
  return notify;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ id: number; message: string; error: boolean; action?: ToastAction }>();
  const notify = useCallback<Notify>((message, tone, action) => {
    // Replace stale feedback and restart the timer even for repeated actions.
    setNotice(previous => ({ id: (previous?.id ?? 0) + 1, message, action, error: tone === "error" }));
  }, []);

  return (
    <ToastContext.Provider value={notify}>
      {children}
      {notice && (
        <Toast.Provider duration={notice.action ? 8000 : 4000}>
          <Toast.Root
            key={notice.id}
            data-slot="toast"
            className="flex items-center gap-3 rounded-2xl bg-primary py-2 pr-2 pl-4 text-primary-foreground shadow-lg"
          >
            {notice.error ? (
              <CircleAlert aria-hidden className="size-5 shrink-0 text-red-300" />
            ) : (
              <CircleCheck aria-hidden className="size-5 shrink-0 text-accent" />
            )}
            <Toast.Title className="flex-1 text-sm font-semibold">{notice.message}</Toast.Title>
            {notice.action && (
              <Toast.Action
                altText={notice.action.altText}
                onClick={notice.action.onClick}
                className="min-h-11 px-2 text-sm font-bold underline underline-offset-4 focus-visible:outline-accent"
              >
                {notice.action.label}
              </Toast.Action>
            )}
            <Toast.Close
              aria-label="Dismiss notification"
              className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-accent"
            >
              <X aria-hidden className="size-4" />
            </Toast.Close>
          </Toast.Root>
          <Toast.Viewport className="fixed inset-x-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-sm md:right-6 md:bottom-6 md:left-auto md:w-96" />
        </Toast.Provider>
      )}
    </ToastContext.Provider>
  );
}
