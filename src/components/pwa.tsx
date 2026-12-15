"use client";

import { useEffect, useState } from "react";

export function Pwa() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && window.isSecureContext && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => { /* Online use still works if browser storage is unavailable. */ });
    }

    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return offline ? (
    <p role="status" className="bg-primary p-3 text-center text-sm text-primary-foreground">
      You’re offline. Reconnect to scan a cover or update your discoveries.
    </p>
  ) : null;
}
