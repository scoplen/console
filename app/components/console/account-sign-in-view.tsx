// SPDX-License-Identifier: Apache-2.0
import { ShieldCheck } from "lucide-react";
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { Mark, type MarkGesture, type MarkMood } from "~/components/scoplen/mark";
import { Pick } from "~/components/scoplen/pick";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { FieldGroup, FormField } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { useLocale } from "~/lib/locale";
import type { AccountClient } from "~/lib/protocol/account";
import { AccountFailure } from "~/lib/protocol/account-http";
import type { JoinTarget } from "~/lib/protocol/invitation";
import type { InventoryCsvParser } from "~/lib/protocol/inventory-import";
import type { InventoryOpenSshParser } from "~/lib/protocol/inventory-openssh";
import type { RuleGenerator } from "~/lib/protocol/rule-generator";
import type { InvitationCrypto } from "~/lib/protocol/invitation";
import { TeamApi } from "~/lib/protocol/team";
import type { TeamHost } from "~/lib/team-frame";
import { cn } from "~/lib/utils";
import { ConsoleHeader } from "./console-header";
import { TeamBindingUnavailable, TeamBindingView } from "./team-binding-view";
import { TeamWorkspace } from "./team-workspace";

type Translate = (en: string, zh: string) => string;

export function authFeedback(failure: unknown, t: Translate, retryReady = false) {
  if (!(failure instanceof AccountFailure))
    return t(
      "Sign-in could not be completed. Start a fresh sign-in; the previous request is never repeated automatically.",
      "无法完成登录。请重新登录，之前的请求不会自动重放。",
    );
  let message: string;
  if (failure.code === "session_changed") {
    message = t(
      "This tab was cleared. Sign in again to start a fresh session.",
      "此标签页已清除。请重新登录以开始新的会话。",
    );
  } else if (failure.code.endsWith("rate_limited")) {
    const seconds = failure.retryAfter || 60;
    if (failure.operation === "logout") {
      message = retryReady
        ? t(
            "You can retry sign out now. The earlier result remains unconfirmed.",
            "现在可以重试退出。此前的结果仍未确认。",
          )
        : t(
            `Sign out remains unconfirmed. Wait ${seconds} seconds before retrying, or lock this tab locally.`,
            `退出登录尚未确认。请等待 ${seconds} 秒后重试，或在本地锁定此标签页。`,
          );
    } else {
      message = retryReady
        ? t("You can start a new sign-in now.", "现在可以重新登录。")
        : t(
            `Too many attempts. Wait ${seconds} seconds, then start a fresh sign-in.`,
            `尝试次数过多。请等待 ${seconds} 秒后重新登录。`,
          );
    }
  } else if (failure.operation === "logout") {
    message =
      failure.code === "logout_expired"
        ? t(
            "The sign-out retry window has expired. Server sign out remains unconfirmed. Lock this tab to clear its local credentials.",
            "退出确认期限已过，服务器退出仍未确认。请锁定此标签页以清除本地凭据。",
          )
        : failure.changed
          ? t(
              "Sign out remains unconfirmed. Keep this tab open and choose Retry sign out, or lock this tab locally. Protected actions are blocked and no retry runs automatically.",
              "退出登录尚未确认。请保留此标签页并选择重试退出，或在本地锁定标签页。受保护操作已阻止，不会自动重试。",
            )
          : t(
              "Sign out was not confirmed. Keep the original session for an explicit retry, or lock this tab locally. Other browser sessions are unaffected.",
              "退出登录未获确认。可保留原会话并明确重试，或在本地锁定此标签页。其他浏览器会话不受影响。",
            );
  } else if (
    ["invalid_password_input", "password_derivation_failed"].includes(
      failure.code,
    )
  ) {
    message = t(
      "The password could not be checked. Use the exact username and existing Account password in a current browser. Close memory-heavy tabs before trying again; the password check is never weakened.",
      "无法检查密码。请在当前版本的浏览器中输入精确用户名及现有账号密码。重试前可关闭占用大量内存的标签页；密码检查不会降低强度。",
    );
  } else if (failure.code === "password_worker_unavailable") {
    message = t(
      "This browser could not start the password check. Reload the console and use a current browser. Contact the deployment owner if the problem continues.",
      "浏览器无法启动密码检查。请重新加载控制台并使用当前版本的浏览器。若问题持续，请联系部署所有者。",
    );
  } else if (failure.code === "password_attempt_expired") {
    message = t(
      "The password attempt expired before sign-in. Submit the form again to start a fresh attempt.",
      "密码验证尝试在登录前已过期。请重新提交表单以开始新的尝试。",
    );
  } else if (failure.code === "auth.authentication_required") {
    message = t(
      "Sign-in could not be verified. Check the exact username and existing Account password, then start a fresh attempt.",
      "无法验证登录。请检查精确用户名及现有账号密码，再开始新的尝试。",
    );
  } else if (failure.code === "policy.denied") {
    message = t(
      "This deployment did not allow the sign-in request. Check its console address and contact the deployment owner.",
      "此部署不允许该登录请求。请检查控制台地址并联系部署所有者。",
    );
  } else if (failure.code.endsWith("storage_unavailable")) {
    message = t(
      "The deployment is temporarily unavailable. No session was confirmed. Start a fresh sign-in when it is available.",
      "部署暂时不可用，未确认建立会话。请在服务恢复后重新登录。",
    );
  } else {
    message = t(
      "The sign-in result could not be confirmed. Start a fresh sign-in; no password-login request is replayed automatically.",
      "无法确认登录结果。请重新登录；密码登录请求不会自动重放。",
    );
    if (/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/.test(failure.code))
      message += ` ${t("Code", "代码")}: ${failure.code}`;
  }
  return failure.requestId
    ? `${message} ${t("Reference", "参考编号")}: ${failure.requestId}`
    : message;
}

export function AccountApp({
  client,
  origin,
  shared,
  initialTarget,
  bindingAttempt,
  teamHost,
  invalidLink,
  unavailable,
  demoWorkspace,
}: {
  client?: AccountClient;
  origin: string;
  shared: {
    invitations: InvitationCrypto;
    rules: RuleGenerator;
    csv: InventoryCsvParser;
    openssh: InventoryOpenSshParser;
  };
  initialTarget?: JoinTarget;
  bindingAttempt?: string | null;
  teamHost?: TeamHost;
  invalidLink: boolean;
  unavailable?: "https" | "browser";
  demoWorkspace?: { api: TeamApi; username: string };
}) {
  const { t } = useLocale();
  const binding = bindingAttempt !== undefined;
  const contextLabel = binding
    ? t("Team binding", "团队绑定")
    : teamHost
      ? t("Teams", "团队")
      : t("Team console", "团队控制台");
  const [, redraw] = useReducer((value: number) => value + 1, 0);
  const [api, setApi] = useState<TeamApi | undefined>(demoWorkspace?.api);
  const [username, setUsername] = useState(demoWorkspace?.username ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (demoWorkspace) {
      setApi(demoWorkspace.api);
      setUsername(demoWorkspace.username);
    }
  }, [demoWorkspace]);
  const [failure, setFailure] = useState<unknown>(undefined);
  const [retryReady, setRetryReady] = useState(false);
  const retryDelay =
    !retryReady && failure instanceof AccountFailure && failure.code.endsWith("rate_limited")
      ? failure.retryAfter || 60
      : 0;
  const [focusField, setFocusField] = useState<"username" | "password" | null>(
    null,
  );
  const [gesture, setGesture] = useState<
    { name: MarkGesture; at: number } | undefined
  >(undefined);
  const running = useRef(false);
  const operation = useRef(0);
  const title = useRef<HTMLHeadingElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.title = `Scoplen · ${contextLabel}`;
  }, [contextLabel]);

  useEffect(() => client?.subscribe(redraw), [client]);

  useEffect(() => {
    if (!retryDelay) return;
    const timer = setTimeout(() => setRetryReady(true), retryDelay * 1_000);
    return () => clearTimeout(timer);
  }, [retryDelay]);

  useLayoutEffect(() => {
    if (!api && busy) cancel.current?.focus();
    else if (!api && client?.reason) title.current?.focus();
  }, [api, busy, client?.reason]);

  function lock(reason: "login_cancelled" | "locked_locally") {
    operation.current++;
    running.current = false;
    client?.lock(reason);
    setBusy(false);
    setApi(undefined);
    setFailure(undefined);
  }

  useEffect(() => {
    if (!client?.blocked) return;
    const delay = client.logoutExpiresAt - Date.now();
    if (delay <= 0) return;
    const timer = setTimeout(redraw, delay);
    return () => clearTimeout(timer);
  }, [client, client?.blocked, client?.logoutExpiresAt]);

  async function signIn(form: HTMLFormElement) {
    if (!client || running.current || unavailable || retryDelay) return;
    const ticket = ++operation.current;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    setRetryReady(false);
    setGesture({ name: "hop", at: Date.now() });
    const passwordInput = form.elements.namedItem(
      "password",
    ) as HTMLInputElement;
    const usernameInput = form.elements.namedItem(
      "username",
    ) as HTMLInputElement;
    const name = usernameInput.value;
    let raw = passwordInput.value;
    passwordInput.value = "";
    let owned: Uint8Array | undefined;
    try {
      if (!raw.isWellFormed())
        throw new AccountFailure("login", "invalid_password_input");
      owned = new TextEncoder().encode(raw);
      raw = "";
      await client.signIn(name, owned);
      if (ticket === operation.current && client.authenticated) {
        setUsername(name);
        setApi(new TeamApi(client));
      }
    } catch (error) {
      if (ticket !== operation.current) return;
      setFailure(error);
      setGesture({ name: "shake", at: Date.now() });
    } finally {
      raw = "";
      owned?.fill(0);
      if (ticket === operation.current) {
        running.current = false;
        setBusy(false);
        title.current?.focus();
      }
    }
  }

  async function signOut() {
    if (!client || running.current || retryDelay) return;
    const ticket = ++operation.current;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    setRetryReady(false);
    try {
      await client.signOut();
    } catch (error) {
      if (ticket === operation.current) setFailure(error);
    } finally {
      if (ticket === operation.current) {
        running.current = false;
        setBusy(false);
        if (!client.authenticated) setApi(undefined);
      }
    }
  }

  if (bindingAttempt === null || (teamHost && (teamHost.kind === "binding") !== binding)) {
    return <TeamBindingUnavailable />;
  }

  if ((client?.authenticated || demoWorkspace) && api) {
    const expired = client?.logoutState === "expired";
    const session = {
      busy,
      blocked: client?.blocked ?? false,
      retryBlocked: retryDelay > 0,
      message: expired
        ? t(
            "Sign out remains unconfirmed and its retry window has expired. Lock this tab to remove local access.",
            "退出登录仍未确认，且重试期限已过。请锁定此标签页以清除本地访问。",
          )
        : failure
          ? authFeedback(failure, t, retryReady)
          : "",
      expired,
    };
    if (bindingAttempt) {
      return (
        <TeamBindingView
          key={`${bindingAttempt}:${api.transport.sessionGeneration}`}
          api={api}
          attempt={bindingAttempt}
          bindingHost={teamHost?.kind === "binding" ? teamHost : undefined}
          session={session}
          onLock={() => lock("locked_locally")}
          onSignOut={signOut}
        />
      );
    }
    return (
      <TeamWorkspace
        api={api}
        embedded={Boolean(teamHost)}
        username={username}
        shared={shared}
        initialTarget={initialTarget}
        session={session}
        onLock={() => lock("locked_locally")}
        onSignOut={signOut}
      />
    );
  }

  const unavailableText =
    unavailable === "https"
      ? t(
          "Open this console at its configured HTTPS address. Account passwords and browser sessions require HTTPS.",
          "请使用配置的 HTTPS 地址打开控制台。账号密码及浏览器会话需要 HTTPS。",
        )
      : unavailable === "browser"
        ? t(
            "This browser does not support the required browser-key, Worker and WebAssembly features. Use a current browser over HTTPS.",
            "此浏览器不支持所需的浏览器密钥、Worker 及 WebAssembly 功能。请通过 HTTPS 使用当前版本的浏览器。",
          )
        : undefined;

  const hasError = Boolean(
    failure !== undefined ||
      invalidLink ||
      client?.reason === "refresh_sign_in_required",
  );

  // Mascot mood: eyes closed ("not looking") when focusing password, awake on
  // username, low on sign-in failure.
  const markMood: MarkMood =
    focusField === "password"
      ? "closed"
      : hasError
        ? "low"
        : focusField === "username" || busy
          ? "awake"
          : "rest";

  const hostLabel = (() => {
    try {
      return new URL(origin).host;
    } catch {
      return origin;
    }
  })();

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <ConsoleHeader
        contextLabel={contextLabel}
        crossLink={
          binding || teamHost
            ? undefined
            : { href: "/operator", label: t("Operator access", "Operator 入口") }
        }
      />

      <main
        id="account-main"
        tabIndex={-1}
        className="min-h-0 flex-1 overflow-y-auto focus:outline-none"
      >
        <div className={cn(
          "mx-auto grid grid-cols-1 gap-6 px-4 py-8 wrap-anywhere sm:px-6 lg:items-start lg:py-12",
          binding || teamHost ? "max-w-xl" : "max-w-5xl lg:grid-cols-[minmax(0,1.25fr)_minmax(18rem,0.9fr)]",
          teamHost && "py-5 lg:py-6",
        )}>
          <Card className={teamHost ? "min-w-0 border-0 bg-transparent p-0 shadow-none" : "scoplen-rise p-6 sm:p-8"}>
            {teamHost ? (
              <div>
                <h1
                  id="account-title"
                  ref={title}
                  tabIndex={-1}
                  className="ui-display m-0 text-xl outline-none"
                >
                  {binding ? t("Sign in as an Owner", "以所有者身份登录") : t("Sign in to your teams", "登录您的团队")}
                </h1>
                <p className="mt-1 mb-0 font-mono text-sm text-muted-foreground select-text">{hostLabel}</p>
              </div>
            ) : (
              <div className="flex items-start gap-4">
                <div
                  className={
                    hasError
                      ? "grid size-14 shrink-0 place-items-center rounded-xl border-(length:--scoplen-border-width) border-border bg-inset/60 text-attention"
                      : "grid size-14 shrink-0 place-items-center rounded-xl border-(length:--scoplen-border-width) border-border bg-inset/60 text-primary"
                  }
                >
                  <Mark
                    size="2.75rem"
                    mood={markMood}
                    look={
                      focusField === "username" ? { x: 0, y: 0.35 } : undefined
                    }
                    gesture={gesture}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="m-0 font-mono text-xs tracking-wide text-muted-foreground uppercase">
                    {binding
                      ? t("Team binding", "团队绑定")
                      : initialTarget
                        ? t("Team invitation", "团队邀请")
                        : t("Existing Account", "现有账号")}
                  </p>
                  <h1
                    id="account-title"
                    ref={title}
                    tabIndex={-1}
                    className="ui-display mt-1 mb-0 text-2xl leading-tight outline-none sm:text-3xl"
                  >
                    {binding
                      ? t("Sign in to confirm the binding", "登录以确认绑定")
                      : t("Sign in to your teams", "登录您的团队")}
                  </h1>
                </div>
              </div>
            )}

            {!teamHost && <p className="select-text m-0 text-sm leading-relaxed text-muted-foreground">
              {binding
                ? t(
                    "Use your Scoplen Account on this deployment. The organization’s current Owner can review and approve the hosting request.",
                    "请使用您在此部署上的 Scoplen 账号登录。组织的当前所有者可以审阅并确认托管请求。",
                  )
                : t(
                    "Manage your teams, members and shared access with your existing Account. Use this deployment's exact username and password.",
                    "使用现有账号管理团队、成员及共享访问。请输入此部署的精确用户名及密码。",
                  )}
            </p>}

            {unavailableText ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>
                  {t("HTTPS & browser requirements", "HTTPS 与浏览器要求")}
                </AlertTitle>
                <AlertDescription className="select-text">
                  {unavailableText}
                </AlertDescription>
              </Alert>
            ) : null}

            {invalidLink ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription className="select-text">
                  {t(
                    "This invitation link is invalid. Ask for the original link and its separate invitation password. You can still sign in to your teams.",
                    "邀请链接无效。请索取原始链接及单独的邀请密码。您仍可登录自己的团队。",
                  )}
                </AlertDescription>
              </Alert>
            ) : null}

            {!busy && !failure && (client?.reason === "locked_locally" || client?.reason === "login_cancelled") ? (
              <Alert variant="info" role="status">
                <AlertDescription className="select-text">
                  {client.reason === "login_cancelled"
                    ? t("Sign-in cancelled. Enter your password to start again.", "登录已取消。请重新输入密码以登录。")
                    : t(
                        "This tab is locked locally. Server sign out was not confirmed.",
                        "此标签页已在本地锁定。服务器退出状态尚未确认。",
                      )}
                </AlertDescription>
              </Alert>
            ) : null}

            {client?.reason === "signed_out" && !busy && !failure ? (
              <Alert variant="info" role="status">
                <AlertDescription className="select-text">
                  {t(
                    "This browser session was signed out. Other sessions are unaffected.",
                    "此浏览器会话已退出，其他会话不受影响。",
                  )}
                </AlertDescription>
              </Alert>
            ) : null}

            {client?.reason === "refresh_sign_in_required" ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription className="select-text">
                  {t(
                    "The session could not be refreshed. Sign in again with a fresh password attempt. Any earlier unconfirmed team operation still needs review; a new session cannot confirm its original receipt.",
                    "无法刷新会话。请使用新的密码验证尝试重新登录。之前未确认的团队操作仍需审阅，新会话不能确认其原回执。",
                  )}
                </AlertDescription>
              </Alert>
            ) : null}

            {failure !== undefined ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription className="select-text">
                  {authFeedback(failure, t, retryReady)}
                </AlertDescription>
              </Alert>
            ) : null}

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void signIn(event.currentTarget);
              }}
            >
              <fieldset
                disabled={Boolean(unavailable) || !client}
                className="m-0 min-w-0 border-0 p-0"
              >
                <FieldGroup>
                  <FormField
                    label={t("Username", "用户名")}
                    htmlFor="scoplen-login-username"
                    hint={teamHost ? undefined : t(
                      "Use the exact deployment username. An email address is not a username alias.",
                      "请使用此部署的精确用户名。电子邮件地址不是用户名别名。",
                    )}
                  >
                    <Input
                      id="scoplen-login-username"
                      name="username"
                      disabled={busy}
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      minLength={3}
                      maxLength={64}
                      required
                      defaultValue={username}
                      onFocus={() => setFocusField("username")}
                      onBlur={() => setFocusField(null)}
                    />
                  </FormField>

                  <FormField
                    label={t("Account password", "账号密码")}
                    htmlFor="scoplen-login-password"
                    hint={teamHost ? undefined : t(
                      "Argon2 verification runs inside an isolated Web Worker.",
                      "密码校验在隔离的 Web Worker 中执行，不离开本机。",
                    )}
                  >
                    <Input
                      id="scoplen-login-password"
                      name="password"
                      disabled={busy}
                      type="password"
                      autoComplete="current-password"
                      maxLength={2_048}
                      required
                      onFocus={() => setFocusField("password")}
                      onBlur={() => setFocusField(null)}
                    />
                  </FormField>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Button
                      type="submit"
                      variant="primary"
                      busy={busy}
                      disabled={retryDelay > 0}
                      className="h-auto min-h-9 max-w-full whitespace-normal"
                    >
                      {busy
                        ? t("Checking your password…", "正在检查密码…")
                        : t("Sign in", "登录")}
                    </Button>
                    {busy ? (
                      <Button
                        ref={cancel}
                        variant="ghost"
                        className="h-auto min-h-9 max-w-full whitespace-normal"
                        onClick={() => lock("login_cancelled")}
                      >
                        {t("Cancel and clear this tab", "取消并清除此标签页")}
                      </Button>
                    ) : null}
                  </div>
                </FieldGroup>
              </fieldset>
            </form>

            {!binding && !teamHost && (
              <p className="select-text m-0 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
                {t(
                  "Create an Account, recover a password and open a Personal vault in the desktop app. This console does not open SSH sessions.",
                  "请在桌面端创建账号、恢复密码及打开个人保险库。本控制台不会发起 SSH 会话。",
                )}
              </p>
            )}
          </Card>

          {!binding && !teamHost && <div className="flex flex-col gap-4">
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between">
                <CardTitle as="h2">
                  {t("Your team workspace", "您的团队空间")}
                </CardTitle>
                <Badge variant="outline">DPoP + WASM</Badge>
              </CardHeader>
              <CardContent>
                <ol className="m-0 flex list-none flex-col gap-3 p-0">
                  {[
                    {
                      num: "01",
                      active: true,
                      title: t("Choose a team", "选择团队"),
                      desc: t(
                        "Use a current membership, create a permitted team or accept an invitation addressed to your Account.",
                        "使用当前成员资格、创建获准的团队，或接受发给您账号的邀请。",
                      ),
                    },
                    {
                      num: "02",
                      active: false,
                      title: t("Configure shared access", "配置共享访问"),
                      desc: t(
                        "Manage inventory and members. Grant asset visibility and connection permission separately.",
                        "管理资产及成员，分别授予资产可见与连接权限。",
                      ),
                    },
                    {
                      num: "03",
                      active: false,
                      title: t("Sign out when finished", "完成后退出登录"),
                      desc: t(
                        "Confirm server sign out, or lock this tab locally. Reloading always requires a fresh sign-in.",
                        "确认服务器退出，或在本地锁定此标签页。重新加载后始终需要重新登录。",
                      ),
                    },
                  ].map((stepItem) => (
                    <li
                      key={stepItem.num}
                      className={
                        stepItem.active
                          ? "relative flex items-start gap-3 rounded-lg border-(length:--scoplen-border-width) border-border bg-inset/60 px-3.5 py-2.5"
                          : "flex items-start gap-3 px-3.5 py-1.5"
                      }
                    >
                      {stepItem.active ? <Pick /> : null}
                      <span className="shrink-0 font-mono text-xs font-medium whitespace-nowrap text-primary tabular-nums">
                        {stepItem.num}
                      </span>
                      <div className="min-w-0">
                        <p className="m-0 text-sm font-medium text-foreground">
                          {stepItem.title}
                        </p>
                        <p className="mt-0.5 mb-0 text-xs text-muted-foreground">
                          {stepItem.desc}
                        </p>
                      </div>
                    </li>
                  ))}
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
                  {t("Personal keys stay in the app", "个人密钥保留在桌面端")}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="select-text m-0 text-xs leading-relaxed text-muted-foreground">
                  {t(
                    "Team data is visible to this deployment. This browser session opens no Personal vault, Account roots or enrolled Device credentials.",
                    "团队数据可由此部署读取。此浏览器会话不会打开个人保险库、账号根密钥或已注册设备的凭据。",
                  )}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-inset/65 px-3 py-2 text-xs text-muted-foreground">
                  <span>{t("Deployment", "部署实例")}</span>
                  <span className="select-text font-mono text-foreground">
                    {hostLabel}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>}
        </div>
      </main>
    </div>
  );
}
