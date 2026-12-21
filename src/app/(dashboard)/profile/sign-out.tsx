"use client";

import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { storeSelection } from "@/features/shops/session";
import { clearScanner, hasSavedCovers } from "@/features/scanner/draft";
import { authClient } from "@/lib/auth-client";

export function SignOut() {
  const toast = useToast();
  const client = useQueryClient();
  const [failed, setFailed] = useState(false);
  async function logout() {
    try {
      if (await hasSavedCovers().catch(() => true) &&
          !window.confirm("Signing out clears saved covers and unfinished photos on this device. Sign out?")) return;
      const result = await authClient.signOut();
      if (!result.error) {
        client.clear();
        storeSelection(null);
        await clearScanner().catch(() => {
          window.alert("Couldn’t clear local covers. Clear site data before sharing this device.");
        });
        if ("BroadcastChannel" in window) {
          const channel = new BroadcastChannel("deeg-sign-out");
          channel.postMessage("signed-out");
          channel.close();
        }
        return window.location.replace("/sign-in");
      }
    } catch {
      // Keep the user on this page if the session could not be revoked.
    }
    toast("Couldn’t sign out.", "error");
    setFailed(true);
  }
  return (
    <>
      <Button
        onClick={logout}
        className="px-6 font-normal"
      >
        Sign out
      </Button>
      {failed && <p role="alert">Sign-out failed. Try again.</p>}
    </>
  );
}
