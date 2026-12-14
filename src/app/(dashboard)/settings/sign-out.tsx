"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function SignOut() {
  const [failed, setFailed] = useState(false);
  async function logout() {
    try {
      const result = await authClient.signOut();
      if (!result.error) return window.location.replace("/sign-in");
    } catch {
      // Keep the user on this page if the session could not be revoked.
    }
    setFailed(true);
  }
  return (
    <>
      <button onClick={logout} className="rounded-full bg-primary px-6 py-3 text-primary-foreground">Sign out</button>
      {failed && <p role="alert">Sign-out failed. Try again.</p>}
    </>
  );
}
