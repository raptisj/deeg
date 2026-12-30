"use client";

import { mbid } from "@/lib/metadata";
import { shopReturn } from "@/lib/shops";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { authClient } from "@/lib/auth-client";
import { Card, CardContent } from "@/components/ui/card";

const titles = {
  login: "Sign in",
  register: "Create account",
  forgot: "Send reset link",
  reset: "Reset password",
};
type Mode = keyof typeof titles;
const subscribe = () => () => {};
const input =
  "mt-1 block w-full rounded-lg border bg-background p-3 font-normal";
const failure =
  "We couldn’t complete that request. Check your details or try again later.";

function passwordSchema(mode: Mode) {
  if (mode === "forgot") return z.undefined().optional();
  const minimum = mode === "login" ? 1 : 12;
  return z.string().min(minimum).max(128);
}

export function AuthForm({
  google,
  mail,
  skipEmailVerification,
}: {
  google: boolean;
  mail: boolean;
  skipEmailVerification: boolean;
}) {
  const email = mail || skipEmailVerification;
  const params = useSearchParams();
  const album = mbid.safeParse(params.get("album")).data;
  const destination = album ? "/discover/albums/" + album : shopReturn(params.get("shop"));
  const shop = !album && destination !== "/home";
  const signIn = "/sign-in" + (album ? "?album=" + album : shop ? "?shop=" + params.get("shop") : "");
  const callback = signIn + (shop || album ? "&" : "?");
  const token = z
    .string()
    .regex(/^[\w-]{1,512}$/)
    .safeParse(params.get("token"));
  const [mode, setMode] = useState<Mode>(
    mail && token.success ? "reset" : "login",
  );
  const [busy, setBusy] = useState(false);
  // Keep the native submit button disabled until React can intercept the form.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [message, setMessage] = useState(function initialMessage() {
    if (params.has("error") || (params.has("token") && !token.success)) {
      return { text: "The link or sign-in attempt failed. Please try again.", error: true };
    }
    if (params.get("verified") === "1")
      return { text: "Email verified. Sign in to continue.", error: false };
    return null;
  });

  function setError(text: string) {
    setMessage({ text, error: true });
  }

  function change(next: Mode, notice = "") {
    if (mode === "reset" || params.size)
      history.replaceState(null, "", signIn);
    setMode(next);
    setMessage(notice ? { text: notice, error: false } : null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = z
      .object({
        email: mode === "reset" ? z.undefined().optional() : z.email().max(254),
        password: passwordSchema(mode),
        name:
          mode === "register"
            ? z.string().trim().min(1).max(100)
            : z.undefined().optional(),
      })
      .safeParse(Object.fromEntries(data));
    if (!parsed.success)
      return setError("Please check the fields and try again.");
    const { email = "", password = "", name = "" } = parsed.data;
    setBusy(true);
    setMessage(null);
    try {
      if (mode === "register") {
        const result = await authClient.signUp.email({
          email,
          password,
          name,
          callbackURL: callback + "verified=1",
        });
        if (result.error) return setError(failure);
        if (skipEmailVerification) return window.location.replace(destination);
        change(
          "login",
          "Check your inbox for a verification link if your account needs verification.",
        );
      } else if (mode === "forgot") {
        const result = await authClient.requestPasswordReset({
          email,
          redirectTo: signIn,
        });
        if (result.error) return setError(failure);
        change(
          "login",
          "If the account exists, check your inbox for a reset link.",
        );
      } else if (mode === "reset" && token.success) {
        const result = await authClient.resetPassword({
          token: token.data,
          newPassword: password,
        });
        if (result.error)
          return setError(
            "This link may have expired. Request a new reset link.",
          );
        change("login", "Password updated. Sign in again.");
      } else if (mode === "login") {
        const result = await authClient.signIn.email({
          email,
          password,
          callbackURL: destination,
        });
        if (result.error)
          return setError(
            skipEmailVerification
              ? "Sign-in failed. Check your email and password."
              : "Sign-in failed. Check your details and verify your email.",
          );
        window.location.replace(destination);
      }
    } catch {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setBusy(true);
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: destination,
        errorCallbackURL: callback + "error=1",
      });
      if (result.error) setError(failure);
    } catch {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-5">
        <h1 className="text-3xl!">{titles[mode]}</h1>
        {shop && <p className="mt-2 text-sm">Sign in to return to the shop and start a private dig.</p>}
        {message && (
          <p
            role={message.error ? "alert" : "status"}
            className={message.error ? "rounded-lg border border-red-200 bg-red-50 p-3 text-red-900" : undefined}
          >
            {message.text}
          </p>
        )}
        {!google && !email && (
          <p>Sign-in is unavailable until a provider is configured.</p>
        )}
        {google && mode === "login" && (
          <Button
            variant="outline"
            type="button"
            className="w-full p-3"
            disabled={busy}
            onClick={signInWithGoogle}
          >
            Continue with Google
          </Button>
        )}
        {email && (
          <>
            <form
              key={mode}
              method="post"
              onSubmit={submit}
              className="space-y-4 font-medium"
            >
              {mode === "register" && (
                <Label className="block">
                  Name
                  <Input
                    className={input}
                    name="name"
                    autoComplete="name"
                    maxLength={100}
                    required
                  />
                </Label>
              )}
              {mode !== "reset" && (
                <Label className="block">
                  Email
                  <Input
                    className={input}
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                  />
                </Label>
              )}
              {mode !== "forgot" && (
                <Label className="block">
                  {mode === "login"
                    ? "Password"
                    : "Password (12–128 characters)"}
                  <Input
                    className={input}
                    name="password"
                    type="password"
                    maxLength={128}
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    minLength={mode === "login" ? 1 : 12}
                    required
                  />
                </Label>
              )}
              <Button
                className="w-full p-3 disabled:opacity-60"
                disabled={!ready || busy}
              >
                {titles[mode]}
              </Button>
            </form>
            <div className="flex flex-wrap justify-between gap-3 text-sm underline-offset-4">
              {mode === "login" ? (
                <>
                  <Button
                    variant="link"
                    size="auto"
                    disabled={busy}
                    onClick={() => change("register")}
                  >
                    Create account
                  </Button>
                  {mail && (
                    <Button
                      variant="link"
                      size="auto"
                      disabled={busy}
                      onClick={() => change("forgot")}
                    >
                      Forgot password?
                    </Button>
                  )}
                </>
              ) : (
                <Button
                  variant="link"
                  size="auto"
                  disabled={busy}
                  onClick={() => change("login")}
                >
                  Back to sign in
                </Button>
              )}
            </div>
          </>
        )}
        {(mode === "login" || mode === "register") && (
          <p className="text-sm leading-relaxed text-muted-foreground">
            By continuing, you agree to the{" "}
            <Link className="underline underline-offset-4" href="/terms">Terms of Use</Link>{" "}
            and acknowledge the{" "}
            <Link className="underline underline-offset-4" href="/privacy">Privacy Policy</Link>.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
