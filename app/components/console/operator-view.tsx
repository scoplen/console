// SPDX-License-Identifier: Apache-2.0
import { KeyRound, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Mark, type MarkGesture, type MarkMood } from "~/components/scoplen/mark";
import { Pick } from "~/components/scoplen/pick";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { useLocale } from "~/lib/locale";
import { ConsoleFailure, type OperatorClient } from "~/lib/protocol/operator";
import { cn } from "~/lib/utils";
import { ConsoleHeader } from "./console-header";

function failureText(error: unknown): string {
  if (
    error instanceof DOMException &&
    ["NotAllowedError", "AbortError"].includes(error.name)
  )
    return "The passkey request was cancelled or expired. Try again to start a fresh request.";
  if (!(error instanceof ConsoleFailure))
    return "The request could not be completed. Check your connection and try a fresh passkey request.";
  if (error.operation === "logout") {
    if (error.code === "logout_expired")
      return "This session can no longer confirm sign out. Lock this tab to remove its local access. Signing in again cannot confirm whether the earlier sign out completed.";
    if (error.uncertain)
      return "Sign out has not been confirmed. This session may already have ended. Keep this tab open and choose Retry sign out, or lock this tab locally. No retry runs automatically.";
    if (error.code === "auth.rate_limited")
      return (
        "Sign out was limited. This request revoked no session. Wait " +
        (error.retryAfter || 60) +
        " seconds before choosing Retry sign out."
      );
    if (error.code === "auth.authentication_required")
      return "This session could not be verified. An earlier sign out remains unconfirmed. Choose Retry sign out while it is available, or lock this tab locally.";
    return "Sign out was not confirmed. This request ended no session. Choose Retry sign out when the deployment is available, or lock this tab locally.";
  }
  if (error.uncertain && error.operation === "setup")
    return "Registration may have completed. Keep the passkey you created and sign in with it. Do not create another passkey automatically.";
  if (error.uncertain)
    return "The session response could not be confirmed. Sign in again with a fresh passkey request; the previous request will not be repeated.";
  switch (error.code) {
    case "auth.rate_limited":
      return `Too many attempts. Wait ${error.retryAfter || 60} seconds before starting a fresh request.`;
    case "auth.authentication_required":
    case "sign_in_required":
      return "Your sign-in could not be verified. Sign in again with a fresh passkey request.";
    case "policy.denied":
      return "This deployment did not allow the request. Check that you opened its configured console address and have Operator access.";
    case "auth.storage_unavailable":
      return "The deployment is temporarily unavailable. No change was confirmed. Try a fresh request when it is available.";
    case "auth.invalid_dpop_proof":
      return "This tab's browser key could not be verified. Check your device clock, then sign in again.";
    case "ceremony_expired":
      return "The passkey request expired. Try again to start a fresh request.";
    case "passkey_unavailable":
      return "No compatible passkey was returned. Try again with a discoverable passkey that supports user verification.";
    default:
      return "The server response could not be verified. Check the deployment and start a fresh request.";
  }
}

export function OperatorView({
  client,
  invalidLink,
  unavailable,
}: {
  client: OperatorClient;
  invalidLink: boolean;
  unavailable?: string;
}) {
  const { t } = useLocale();
  const [step, setStep] = useState<"setup" | "login" | "session" | "logout">(
    client.canSetup ? "setup" : "login",
  );
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [message, setMessage] = useState(
    invalidLink
      ? "This setup link is invalid. Open the complete setup link from the server's local bootstrap output, or sign in if setup is already complete."
      : "",
  );
  const [error, setError] = useState(invalidLink);
  const [logoutExpired, setLogoutExpired] = useState(false);
  const [gesture, setGesture] = useState<
    { name: MarkGesture; at: number } | undefined
  >(undefined);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `Scoplen · ${t("Operator console", "Operator 控制台")}`;
  }, [t]);

  useEffect(() => {
    if (step !== "logout" || busy) return;
    const remaining = client.logoutExpiresAt - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(() => setLogoutExpired(true), remaining);
    return () => clearTimeout(timer);
  }, [step, busy, client]);

  function trigger(name: MarkGesture) {
    setGesture({ name, at: Date.now() });
  }

  async function signOut() {
    if (running.current || unavailable) return;
    running.current = true;
    setBusy(true);
    setStep("logout");
    setError(false);
    setLogoutExpired(false);
    setMessage("Signing out of this session…");
    try {
      await client.signOut();
      setStep("login");
      setMessage(
        "This session is signed out. Its server credentials have been revoked.",
      );
      trigger("rock");
    } catch (failure) {
      setError(true);
      setMessage(failureText(failure));
      trigger("shake");
      if (client.logoutState === "idle") {
        setStep("login");
      } else {
        setLogoutExpired(
          client.logoutState === "expired" ||
            client.logoutExpiresAt <= Date.now(),
        );
      }
    } finally {
      running.current = false;
      setBusy(false);
      titleRef.current?.focus();
    }
  }

  async function act() {
    if (running.current || unavailable) return;
    running.current = true;
    setBusy(true);
    setMessage("");
    setError(false);
    try {
      if (step === "setup") {
        await client.register();
        setStep("login");
        setMessage(
          "Your passkey was created. Sign in with it to open the Operator console.",
        );
        trigger("hop");
      } else if (step === "login") {
        await client.signIn();
        setStep("session");
        setMessage("Signed in as a deployment Operator.");
        trigger("hop");
      }
    } catch (failure) {
      setError(true);
      setMessage(failureText(failure));
      trigger("shake");
      if (failure instanceof ConsoleFailure) {
        if (step === "setup" && failure.uncertain) setStep("login");
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function lock() {
    client.lock();
    setStep("login");
    setError(false);
    setMessage(
      "This tab is locked locally. This does not confirm server sign out. Sign in again to continue.",
    );
    trigger("rock");
    titleRef.current?.focus();
  }

  const title =
    step === "setup"
      ? "Create your Operator passkey"
      : step === "login"
        ? "Sign in to your deployment"
        : step === "logout"
          ? "Sign out of this session"
          : "Signed in as an Operator";

  const action =
    step === "setup"
      ? "Create passkey"
      : step === "login"
        ? "Sign in with passkey"
        : step === "logout"
          ? "Retry sign out"
          : "Sign out";

  const markMood: MarkMood = error
    ? "low"
    : busy || step === "session" || step === "setup"
      ? "awake"
      : "rest";

  const hostLabel = (() => {
    try {
      return new URL(client.origin).host;
    } catch {
      return client.origin;
    }
  })();

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <ConsoleHeader
        contextLabel={t("Operator console", "Operator 控制台")}
        crossLink={
          step === "login" || step === "setup"
            ? { href: "/", label: t("Team console", "团队控制台") }
            : undefined
        }
        sessionControls={
          step === "session" || step === "logout"
            ? {
                busy,
                lockLabel: "Lock this tab",
                signOutLabel: step === "logout" ? "Retry sign out" : "Sign out",
                signOutDisabled:
                  Boolean(unavailable) || (step === "logout" && logoutExpired),
                onLock: lock,
                onSignOut: () => void signOut(),
              }
            : undefined
        }
      />

      <main
        id="main"
        tabIndex={-1}
        className="min-h-0 flex-1 overflow-y-auto focus:outline-none"
      >
        <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.9fr)] lg:items-start lg:py-12">
          <Card className="scoplen-rise p-6 sm:p-8">
            <div className="flex items-start gap-4">
              <div
                className={cn(
                  "grid size-14 shrink-0 place-items-center rounded-xl border-(length:--scoplen-border-width) border-border bg-inset/60",
                  error ? "text-attention" : "text-primary",
                )}
              >
                <Mark
                  size="2.75rem"
                  mood={markMood}
                  gesture={gesture}
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="m-0 font-mono text-xs tracking-wide text-muted-foreground uppercase">
                  {step === "setup"
                    ? "First Operator"
                    : step === "login"
                      ? "Operator access"
                      : "Operator session"}
                </p>
                <h1
                  id="title"
                  ref={titleRef}
                  tabIndex={-1}
                  className="ui-display mt-1 mb-0 text-2xl leading-tight outline-none sm:text-3xl"
                >
                  {title}
                </h1>
              </div>
            </div>

            <p className="select-text m-0 text-sm leading-relaxed text-muted-foreground">
              {step === "setup"
                ? "Use a passkey to administer this Scoplen deployment. Your device will ask you to verify and save it."
                : step === "login"
                  ? "Use the passkey registered for this deployment. Your device will ask you to verify."
                  : step === "logout"
                    ? "Sign out ends this browser session. Other browser sessions stay signed in. Lock this tab only removes access from this tab."
                    : "Your Operator passkey controls this deployment. You can sign out of this browser session or lock this tab locally."}
            </p>

            {unavailable ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>
                  HTTPS and a compatible browser are required
                </AlertTitle>
                <AlertDescription className="select-text">
                  {unavailable}
                </AlertDescription>
              </Alert>
            ) : null}

            {message ? (
              <Alert
                variant={error ? "destructive" : "info"}
                role={error ? "alert" : "status"}
                aria-live="polite"
                aria-atomic="true"
              >
                <AlertDescription className="select-text">
                  {message}
                </AlertDescription>
              </Alert>
            ) : null}

            {step === "logout" && logoutExpired ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription className="select-text">
                  The retry window has expired. Server sign out remains
                  unconfirmed. Use Lock this tab to remove local access.
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                variant={
                  step === "session" || step === "logout"
                    ? "destructive"
                    : "primary"
                }
                busy={busy}
                disabled={
                  Boolean(unavailable) ||
                  (step === "logout" && logoutExpired)
                }
                onClick={() => {
                  if (step === "logout" || step === "session") void signOut();
                  else void act();
                }}
              >
                <KeyRound aria-hidden="true" className="size-4" />
                {busy
                  ? step === "logout"
                    ? "Signing out…"
                    : "Waiting for your passkey…"
                  : action}
              </Button>

              {step === "login" && client.canReturnToSetup ? (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setStep("setup");
                    setMessage(
                      "Use the original setup link only if the passkey could not sign in and setup is still pending.",
                    );
                    setError(false);
                  }}
                >
                  Return to pending setup
                </Button>
              ) : null}

              {step === "setup" ? (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setStep("login");
                    setMessage("");
                    setError(false);
                  }}
                >
                  Already created a passkey? Sign in
                </Button>
              ) : null}
            </div>

            <p className="select-text m-0 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
              {step === "logout"
                ? "Wait for the server to confirm sign out. No retry runs automatically. Other browser sessions are unaffected."
                : step === "session"
                  ? "Sign out revokes this session on the server. Lock this tab only removes credentials from this tab."
                  : "A passkey authenticates the deployment Operator. Account credentials and team memberships are separate."}
            </p>
          </Card>

          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Your Operator session</CardTitle>
                <Badge variant="outline">WebAuthn + DPoP</Badge>
              </CardHeader>
              <CardContent>
                <ol className="m-0 flex list-none flex-col gap-3 p-0">
                  {[
                    {
                      id: "setup" as const,
                      num: "01",
                      title: "Create an Operator passkey",
                      desc: "Register once using the server's setup link.",
                    },
                    {
                      id: "login" as const,
                      num: "02",
                      title: "Sign in to this deployment",
                      desc: "Verify with your saved passkey.",
                    },
                    {
                      id: "session" as const,
                      num: "03",
                      title: "End this session",
                      desc: "Sign out when you finish administering this deployment.",
                    },
                  ].map((item) => {
                    const current =
                      step === item.id ||
                      (step === "logout" && item.id === "session");
                    return (
                      <li
                        key={item.num}
                        aria-current={current ? "step" : undefined}
                        className={cn(
                          "relative flex items-start gap-3 rounded-lg border-(length:--scoplen-border-width) px-3.5 py-2.5",
                          current
                            ? "border-border bg-inset/60 shadow-(--scoplen-shadow-card)"
                            : "border-transparent",
                        )}
                      >
                        {current ? <Pick /> : null}
                        <span className="font-mono text-xs font-medium text-primary tabular-nums">
                          {item.num}
                        </span>
                        <div className="min-w-0">
                          <p className="m-0 text-sm font-medium text-foreground">
                            {item.title}
                          </p>
                          <p className="mt-0.5 mb-0 text-xs text-muted-foreground">
                            {item.desc}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck
                    aria-hidden="true"
                    className="size-4 text-primary"
                  />
                  Keys stay with you
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="select-text m-0 text-xs leading-relaxed text-muted-foreground">
                  Your browser holds its own non-extractable DPoP signing key.
                  The console keeps sign-in credentials in memory only and
                  requires a fresh passkey verification after a reload.
                </p>
                <div className="flex items-center justify-between gap-2 rounded-md bg-inset/65 px-3 py-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock aria-hidden="true" className="size-3.5" />
                    Self-hosted deployment
                  </span>
                  <span className="select-text font-mono text-foreground">
                    {hostLabel}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
