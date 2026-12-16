"use client";

import { useMutation } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";

export function VerifyEmail({
  email,
  canSend,
}: {
  email: string;
  canSend: boolean;
}) {
  const send = useMutation({
    mutationFn: async () => {
      const result = await authClient.sendVerificationEmail({
        email,
        callbackURL: "/settings",
      });
      if (result.error) throw new Error("Verification request failed");
    },
  });

  if (!canSend) {
    return null;
  }

  return (
    <section className="space-y-2 rounded-xl border p-4 text-sm">
      <h3 className="font-semibold">To do: Verify your email</h3>
      <p>
        Confirm this address belongs to you. You can keep using deeg while you
        test locally.
      </p>
      <>
        <button
          className="font-semibold underline underline-offset-4"
          disabled={send.isPending}
          onClick={() => send.mutate()}
        >
          {send.isPending
            ? "Requesting link…"
            : send.isSuccess
              ? "Request another link"
              : "Send verification email"}
        </button>
        {send.isSuccess && (
          <p role="status">
            Check your inbox and follow the link to verify your email.
          </p>
        )}
        {send.isError && (
          <p role="alert">Couldn’t request a link. Try again later.</p>
        )}
      </>
    </section>
  );
}
