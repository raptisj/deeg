"use client";

import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function SignOut() {
  const client = useQueryClient();
  const [failed, setFailed] = useState(false);
  async function logout() {
    try {
      const result = await authClient.signOut();
      if (!result.error) {
        client.clear();
        return window.location.replace("/sign-in");
      }
    } catch {
      // Keep the user on this page if the session could not be revoked.
    }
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
