// SPDX-License-Identifier: Apache-2.0
import { KeyRound, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Mark, type MarkGesture, type MarkMood } from "~/components/scoplen/mark";
import { Pick } from "~/components/scoplen/pick";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { useLocale } from "~/lib/locale";
import { ConsoleFailure, type OperatorClient } from "~/lib/protocol/operator";
import { cn } from "~/lib/utils";
import { ConsoleHeader } from "./console-header";

type Translate = ReturnType<typeof useLocale>["t"];
type Feedback =
  | "invalid"
  | "registered"
  | "signed-in"
  | "signed-out"
  | "locked"
  | "retry"
  | "return"
  | { failure: unknown }
  | undefined;

function feedbackText(feedback: Feedback, t: Translate): string {
  switch (feedback) {
    case undefined:
      return "";
    case "invalid":
      return t(
        "This setup link is invalid. Open the complete link from the server's local setup output or sign in if setup is complete.",
        "设置链接无效。请打开服务器本地输出的完整设置链接，或在已完成设置时直接登录。",
      );
    case "registered":
      return t(
        "Passkey created. Sign in with it to open the Operator console.",
        "通行密钥已创建。请使用该密钥登录部署管理控制台。",
      );
    case "signed-in":
      return t("Signed in as a deployment Operator.", "你已作为部署管理员登录。");
    case "signed-out":
      return t(
        "Signed out. The server revoked this session's credentials.",
        "已退出登录，服务器已撤销此会话的凭据。",
      );
    case "locked":
      return t(
        "This tab is locked locally. Server sign out is unconfirmed. Sign in again to continue.",
        "此标签页已在本地锁定，服务器退出状态尚未确认。请重新登录以继续。",
      );
    case "retry":
      return t(
        "You can retry sign out now. The earlier request is still unconfirmed.",
        "现在可以重试退出。此前的退出请求仍未确认。",
      );
    case "return":
      return t(
        "Use the original setup link only if sign-in failed and setup is still pending.",
        "仅在登录失败且尚未完成设置时，使用原设置链接。",
      );
  }
  const error = feedback.failure;
  if (
    error instanceof DOMException &&
    ["NotAllowedError", "AbortError"].includes(error.name)
  )
    return t(
      "The passkey request was cancelled or expired. Start a fresh request.",
      "通行密钥请求已取消或过期，请重新发起请求。",
    );
  if (!(error instanceof ConsoleFailure))
    return t(
      "The request failed. Check the connection and start a fresh passkey request.",
      "请求失败。请检查网络连接，然后重新发起通行密钥请求。",
    );
  if (error.operation === "logout") {
    if (error.uncertain)
      return t(
        "Sign out remains unconfirmed. This session may have ended. Keep this tab open to retry or lock it locally.",
        "退出尚未确认，会话可能已经结束。可保留此标签页并重试退出，或在本地锁定此标签页。",
      );
    if (error.code === "auth.rate_limited")
      return t(
        `Sign out was limited. Wait ${error.retryAfter || 60} seconds before choosing Retry sign out.`,
        `退出请求过于频繁。请等待 ${error.retryAfter || 60} 秒，然后选择“重试退出”。`,
      );
    if (error.code === "auth.authentication_required")
      return t(
        "This session could not be verified. Any earlier sign out remains unconfirmed. Retry or lock this tab locally.",
        "无法验证此会话。先前的退出操作仍未确认，可重试退出或在本地锁定此标签页。",
      );
    return t(
      "Sign out was not confirmed. Retry when the deployment is available or lock this tab locally.",
      "退出尚未确认。请在部署恢复可用后重试，或在本地锁定此标签页。",
    );
  }
  if (error.uncertain && error.operation === "setup")
    return t(
      "Registration may have completed. Keep the passkey and try signing in with it before registering again.",
      "注册可能已经完成。请保留通行密钥，在再次注册前先使用该密钥尝试登录。",
    );
  if (error.uncertain)
    return t(
      "The session response could not be confirmed. Sign in again with a fresh passkey request. The previous request will not be repeated.",
      "会话响应无法确认。请重新使用通行密钥登录，之前的请求不会自动重放。",
    );
  switch (error.code) {
    case "auth.rate_limited":
      return t(
        `Too many attempts. Wait ${error.retryAfter || 60} seconds before trying again.`,
        `尝试次数过多。请等待 ${error.retryAfter || 60} 秒后重试。`,
      );
    case "auth.authentication_required":
    case "sign_in_required":
      return t(
        "Sign-in could not be verified. Start a fresh passkey request.",
        "无法验证登录。请重新发起通行密钥请求。",
      );
    case "policy.denied":
      return t(
        "The deployment denied this request. Check the console address and your Operator access.",
        "部署拒绝了此请求。请核对控制台地址和部署管理权限。",
      );
    case "auth.storage_unavailable":
      return t(
        "The deployment is temporarily unavailable. No change was confirmed. Try again when it is available.",
        "部署暂时不可用，变更尚未确认。请在服务恢复后重试。",
      );
    case "auth.invalid_dpop_proof":
      return t(
        "This tab's browser key could not be verified. Check your device clock and sign in again.",
        "无法验证此标签页的浏览器密钥。请检查设备时钟并重新登录。",
      );
    case "ceremony_expired":
      return t("The passkey request expired. Try again.", "通行密钥请求已过期，请重试。");
    case "passkey_unavailable":
      return t(
        "Use a discoverable passkey with user verification support.",
        "请使用支持用户验证的可发现通行密钥。",
      );
    default:
      return t(
        "The server response could not be verified. Check the deployment and start a fresh request.",
        "无法验证服务器响应。请检查部署并重新发起请求。",
      );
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
  const operation = useRef(0);
  const running = useRef(false);
  const [feedback, setFeedback] = useState<Feedback>(
    invalidLink ? "invalid" : undefined,
  );
  const [logoutExpired, setLogoutExpired] = useState(false);
  const [gesture, setGesture] = useState<
    { name: MarkGesture; at: number } | undefined
  >(undefined);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const ending = step === "session" || step === "logout";
  const error = feedback === "invalid" || typeof feedback === "object";
  const message = busy && step === "logout"
    ? t("Signing out of this session…", "正在退出此会话…")
    : feedbackText(feedback, t);
  const waitSeconds =
    step === "logout" &&
    typeof feedback === "object" &&
    feedback.failure instanceof ConsoleFailure &&
    feedback.failure.code === "auth.rate_limited"
      ? feedback.failure.retryAfter || 60
      : 0;
  const lockedOut = Boolean(unavailable) || logoutExpired || waitSeconds > 0;

  useEffect(() => {
    document.title = `Scoplen · ${t("Operator console", "部署管理控制台")}`;
  }, [t]);

  useEffect(() => () => { operation.current++; }, []);

  useEffect(() => {
    if (!waitSeconds || logoutExpired) return;
    const timer = setTimeout(() => setFeedback("retry"), waitSeconds * 1_000);
    return () => clearTimeout(timer);
  }, [waitSeconds, logoutExpired]);

  useEffect(() => {
    if (step !== "logout" || busy) return;
    const remaining = client.logoutExpiresAt - Date.now();
    if (remaining <= 0) {
      setLogoutExpired(true);
      return;
    }
    const timer = setTimeout(() => setLogoutExpired(true), remaining);
    return () => clearTimeout(timer);
  }, [step, busy, client]);

  function trigger(name: MarkGesture) {
    setGesture({ name, at: Date.now() });
  }

  async function act() {
    if (running.current || lockedOut) return;
    const ticket = ++operation.current;
    running.current = true;
    setBusy(true);
    setFeedback(undefined);
    if (ending) setStep("logout");
    try {
      if (ending) await client.signOut();
      else if (step === "setup") await client.register();
      else await client.signIn();
      if (ticket !== operation.current) return;
      setStep(step === "login" ? "session" : "login");
      setFeedback(ending ? "signed-out" : step === "setup" ? "registered" : "signed-in");
      trigger(ending ? "rock" : "hop");
    } catch (failure) {
      if (ticket !== operation.current) return;
      setFeedback({ failure });
      trigger("shake");
      if (ending) {
        if (client.logoutState === "idle") setStep("login");
        else {
          setLogoutExpired(
            client.logoutState === "expired" || client.logoutExpiresAt <= Date.now(),
          );
          if (!(failure instanceof ConsoleFailure))
            setFeedback({ failure: new ConsoleFailure("logout", "invalid_response", true) });
        }
      } else if (step === "setup" && failure instanceof ConsoleFailure && failure.uncertain) {
        setStep("login");
      }
    } finally {
      if (ticket === operation.current) {
        running.current = false;
        setBusy(false);
        titleRef.current?.focus();
      }
    }
  }

  function lock() {
    operation.current++;
    running.current = false;
    client.lock();
    setBusy(false);
    setStep("login");
    setLogoutExpired(false);
    setFeedback("locked");
    trigger("rock");
    titleRef.current?.focus();
  }

  const title =
    step === "setup"
      ? t("Create your Operator passkey", "创建部署管理员通行密钥")
      : step === "login"
        ? t("Sign in to your deployment", "登录部署管理控制台")
        : step === "logout"
          ? t("Sign out of this session", "退出此会话")
          : t("Signed in as an Operator", "已登录部署管理控制台");

  const action =
    step === "setup"
      ? t("Create passkey", "创建通行密钥")
      : step === "login"
        ? t("Sign in with passkey", "使用通行密钥登录")
        : step === "logout"
          ? t("Retry sign out", "重试退出")
          : t("Sign out", "退出登录");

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
        contextLabel={t("Operator console", "部署管理控制台")}
        crossLink={
          step === "login" || step === "setup"
            ? { href: "/", label: t("Team console", "团队控制台") }
            : undefined
        }
        sessionControls={
          ending
            ? {
                busy,
                lockDisabled: false,
                lockLabel: t("Lock this tab", "锁定此标签页"),
                signOutLabel: action,
                signOutDisabled: lockedOut,
                onLock: lock,
                onSignOut: () => void act(),
              }
            : undefined
        }
      />

      <main
        id="main"
        tabIndex={-1}
        className="min-h-0 flex-1 overflow-y-auto focus:outline-none"
      >
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 px-4 py-8 wrap-anywhere sm:px-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.9fr)] lg:items-start lg:py-12">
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
                    ? t("First Operator", "首位部署管理员")
                    : step === "login"
                      ? t("Operator access", "部署管理权限")
                      : t("Operator session", "部署管理会话")}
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
                ? t(
                    "Use a passkey to administer this Scoplen deployment. Your device will ask you to verify and save it.",
                    "通过通行密钥管理此 Scoplen 部署。请按设备提示验证身份并保存通行密钥。",
                  )
                : step === "login"
                  ? t(
                      "Use the passkey registered for this deployment. Your device will ask you to verify.",
                      "请使用在此部署上注册的通行密钥，按设备提示验证身份。",
                    )
                  : step === "logout"
                    ? t(
                        "Sign out ends only this browser session. Lock this tab clears local access without revoking the session.",
                        "退出登录仅结束当前浏览器会话。锁定标签页只会清除本地访问权限，不会撤销服务器会话。",
                      )
                    : t(
                        "Your Operator passkey controls this deployment. You can sign out of this session or lock this tab locally.",
                        "部署管理员通行密钥用于管理此部署。你可以退出当前会话或在本地锁定此标签页。",
                      )}
            </p>

            {unavailable ? (
              <Alert variant="destructive" role="alert" className="text-foreground">
                <h2 className="m-0 text-sm font-semibold">
                  {t("HTTPS and a compatible browser are required", "需要 HTTPS 和兼容的浏览器")}
                </h2>
                <AlertDescription className="select-text">
                  {unavailable}
                </AlertDescription>
              </Alert>
            ) : null}

            {message && !logoutExpired ? (
              <Alert
                variant={error ? "destructive" : "info"}
                className="text-foreground"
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
              <Alert variant="destructive" role="alert" className="text-foreground">
                <AlertDescription className="select-text">
                  {t(
                    "The retry window has expired. Server sign out remains unconfirmed. Use Lock this tab to remove local access.",
                    "重试期限已过，服务器退出状态仍未确认。请锁定此标签页以清除本地访问权限。",
                  )}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                variant={ending ? "destructive" : "primary"}
                className="h-auto min-h-9 max-w-full whitespace-normal"
                busy={busy}
                disabled={lockedOut}
                onClick={() => void act()}
              >
                <KeyRound aria-hidden="true" className="size-4" />
                {busy
                  ? step === "logout"
                    ? t("Signing out…", "正在退出…")
                    : t("Waiting for your passkey…", "正在等待通行密钥…")
                  : action}
              </Button>

              {step === "login" && client.canReturnToSetup ? (
                <Button
                  variant="ghost"
                  className="h-auto min-h-9 max-w-full whitespace-normal"
                  disabled={busy}
                  onClick={() => {
                    setStep("setup");
                    setFeedback("return");
                    titleRef.current?.focus();
                  }}
                >
                  {t("Return to pending setup", "返回未完成的设置")}
                </Button>
              ) : null}

              {step === "setup" ? (
                <Button
                  variant="ghost"
                  className="h-auto min-h-9 max-w-full whitespace-normal"
                  disabled={busy}
                  onClick={() => {
                    setStep("login");
                    setFeedback(undefined);
                    titleRef.current?.focus();
                  }}
                >
                  {t("Already created a passkey? Sign in", "已有通行密钥？登录")}
                </Button>
              ) : null}
            </div>

            <p className="select-text m-0 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
              {step === "logout"
                ? t(
                    "Wait for confirmation from the server. No retry runs automatically. Other sessions are unaffected.",
                    "请等待服务器确认。系统不会自动重试，其他会话不受影响。",
                  )
                : step === "session"
                  ? t(
                      "Sign out revokes only this session on the server. Lock this tab only removes credentials from this tab.",
                      "退出登录只会撤销服务器上的当前会话。锁定标签页只会清除此标签页中的凭据。",
                    )
                  : t(
                      "A passkey verifies the deployment Operator. Account credentials and team memberships are separate.",
                      "通行密钥用于验证部署管理员身份。账号凭据及团队成员资格单独管理。",
                    )}
            </p>
          </Card>

          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between">
                <CardTitle as="h2">{t("Your Operator session", "管理会话")}</CardTitle>
                <Badge variant="outline">WebAuthn + DPoP</Badge>
              </CardHeader>
              <CardContent>
                <ol className="m-0 flex list-none flex-col gap-3 p-0">
                  {[
                    {
                      id: "setup" as const,
                      num: "01",
                      title: t("Create an Operator passkey", "创建部署管理员通行密钥"),
                      desc: t("Register once using the server's setup link.", "使用服务器提供的设置链接完成首次注册。"),
                    },
                    {
                      id: "login" as const,
                      num: "02",
                      title: t("Sign in to this deployment", "登录此部署"),
                      desc: t("Verify with your saved passkey.", "使用已保存的通行密钥验证身份。"),
                    },
                    {
                      id: "session" as const,
                      num: "03",
                      title: t("End this session", "结束当前会话"),
                      desc: t("Sign out when you finish administering this deployment.", "完成部署管理操作后，请退出登录。"),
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
                        <span className="shrink-0 font-mono text-xs font-medium whitespace-nowrap text-primary tabular-nums">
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
                <CardTitle as="h2" className="flex items-center gap-2 text-base">
                  <ShieldCheck
                    aria-hidden="true"
                    className="size-4 text-primary"
                  />
                  {t("Keys stay with you", "密钥保存在本地")}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="select-text m-0 text-xs leading-relaxed text-muted-foreground">
                  {t(
                    "Your browser holds a non-extractable DPoP signing key. Sign-in credentials stay in memory. Reloading requires a fresh passkey verification.",
                    "浏览器持有不可导出的 DPoP 签名密钥。登录凭据仅保留在内存中，刷新页面后需要重新使用通行密钥验证身份。",
                  )}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-inset/65 px-3 py-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock aria-hidden="true" className="size-3.5" />
                    {t("Deployment address", "部署地址")}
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
