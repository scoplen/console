// SPDX-License-Identifier: Apache-2.0
import { Copy, ExternalLink } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { FieldGroup, FormField } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { useLocale } from "~/lib/locale";
import { requestFeedback } from "~/lib/protocol/feedback";
import type {
  AuthConnectionDraftResource,
  DraftLoginCredentials,
} from "~/lib/protocol/generated/api";
import {
  draftRegistrationSettings,
  IssuerDraftActions,
} from "~/lib/protocol/issuer-draft";
import { RequestFailure, type TeamApi } from "~/lib/protocol/team";
import {
  AuthConnectionPanel,
  type AuthConnectionHandle,
} from "./auth-connection-panel";

export interface IssuerDraftHandle {
  hasLocalWork(): boolean;
}

export function DraftDetail({ draft }: { draft: AuthConnectionDraftResource }) {
  const { t } = useLocale();
  return (
    <div className="select-text rounded-lg border border-border bg-inset/35 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="ui-display m-0 text-sm">
          {t("Issuer draft", "签发方草案")}
        </h3>
        <Badge variant="outline">
          {t("Generation", "草案版本")} · {draft.id}
        </Badge>
      </div>
      <p className="mt-2 mb-0 font-mono text-xs break-all text-foreground" dir="ltr">
        {draft.data.issuer}
      </p>
    </div>
  );
}

export function DraftRegistration({
  origin,
  issuer,
}: {
  origin: string;
  issuer: string;
}) {
  const { t } = useLocale();
  const [settings, setSettings] =
    useState<Awaited<ReturnType<typeof draftRegistrationSettings>>>();
  const [failed, setFailed] = useState(false);
  const [copy, setCopy] = useState<"copied" | "failed">();

  useEffect(() => {
    let active = true;
    void draftRegistrationSettings(origin, issuer).then(
      (value) => {
        if (active) setSettings(value);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [origin, issuer]);

  return (
    <details className="rounded-lg border-(length:--scoplen-border-width) border-border bg-inset/25 px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium text-foreground">
        {t("Application registration details", "应用注册参数")}
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        <p className="select-text m-0 text-xs text-muted-foreground">
          {t(
            "Give these settings to your Auth administrator to register a private, confidential application for human sign-in.",
            "将这些参数交给 Auth 管理员，登记一个私有机密应用并启用人类登录。",
          )}
        </p>
        {failed ? (
          <Alert variant="destructive" role="alert">
            <AlertDescription>
              {t(
                "Registration details could not be generated. Reload this page or use the server CLI worksheet.",
                "无法生成注册参数。请刷新页面或使用服务器 CLI 获取参数。",
              )}
            </AlertDescription>
          </Alert>
        ) : null}
        {settings ? (
          <>
            <dl className="select-text m-0 grid gap-2 text-xs">
              {Object.entries(settings).map(([field, value]) => (
                <div key={field}>
                  <dt className="font-mono text-muted-foreground">{field}</dt>
                  <dd className="m-0 font-mono break-all text-foreground" dir="ltr">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <div>
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      JSON.stringify(settings, null, 2),
                    );
                    setCopy("copied");
                  } catch {
                    setCopy("failed");
                  }
                }}
              >
                <Copy aria-hidden="true" className="size-3.5" />
                {t("Copy registration settings", "复制注册参数")}
              </Button>
            </div>
            {copy ? (
              <p className="m-0 text-xs text-muted-foreground" role="status">
                {copy === "copied"
                  ? t("Registration settings copied.", "已复制注册参数。")
                  : t(
                      "Clipboard unavailable. You can select and copy the values above.",
                      "无法访问剪贴板。可选中并复制上方参数。",
                    )}
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </details>
  );
}

function DraftLoginPanel({
  login,
  busy,
  disabled,
  onStart,
  onRead,
}: {
  login: IssuerDraftActions["login"];
  busy: boolean;
  disabled: boolean;
  onStart: (credentials: DraftLoginCredentials) => void;
  onRead: () => void;
}) {
  const { t } = useLocale();
  const pending =
    login?.kind === "attempt" && login.attempt.status === "pending";

  return (
    <section
      aria-labelledby="issuer-test-heading"
      className="flex flex-col gap-3 rounded-lg border border-border bg-inset/25 p-4"
    >
      <h3 id="issuer-test-heading" className="ui-display m-0 text-base">
        {t("Test sign-in", "测试登录")}
      </h3>

      {login?.kind === "wait" ? (
        <Alert variant="info" role="status">
          <AlertDescription>
            {t(
              "A test may still be active. Wait up to five minutes for it to expire, then start a new test here.",
              "可能仍有测试在进行。请等待最多五分钟，待其过期后在此开始新测试。",
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      {login?.kind === "unavailable" ? (
        <Alert variant="info" role="status">
          <AlertDescription>
            {t(
              "This test is no longer available. Read the current draft before starting a new test.",
              "此次测试已不可用。请先查看当前草案，再开始新测试。",
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      {login?.kind === "expired" ? (
        <Alert variant="info" role="status">
          <AlertDescription>
            {t("The test window has ended. Start a fresh test.", "测试时段已结束。请开始新测试。")}
          </AlertDescription>
        </Alert>
      ) : null}

      {login?.kind === "attempt" ? (
        <Alert
          variant={
            login.attempt.status === "failed" ? "destructive" : "info"
          }
          role="status"
        >
          <AlertDescription>
            {login.attempt.status === "verified"
              ? t(
                  "Sign-in verified. This test leaves team access as it was. Review the test in the Audit timeline.",
                  "登录已验证。团队访问保持原状。可在审计时间线中查看此次测试。",
                )
              : login.attempt.status === "failed"
                ? t(
                    "Sign-in failed. Check the application registration and review the Audit timeline before starting a new test.",
                    "登录失败。请核对应用注册参数并查看审计时间线，再开始新测试。",
                  )
                : t(
                    "Complete sign-in in the new tab, then return here and check the result. Keep this team tab open.",
                    "在新标签页登录，然后返回此处查看结果。请保持此团队标签页打开。",
                  )}
          </AlertDescription>
        </Alert>
      ) : null}

      {pending ? (
        <div className="flex flex-wrap items-center gap-2">
          {login.url && !disabled && !busy ? (
            <a
              href={login.url}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-control inline-flex h-8 items-center gap-1.5 rounded-md bg-raised px-3 text-xs font-medium text-foreground hover:bg-inset"
            >
              <ExternalLink aria-hidden="true" className="size-3.5" />
              {t("Open Auth sign-in in a new tab", "在新标签页打开 Auth 登录")}
            </a>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            busy={busy}
            disabled={disabled}
            onClick={onRead}
          >
            {busy
              ? t("Checking result…", "正在查看结果…")
              : t("Check test result", "查看测试结果")}
          </Button>
        </div>
      ) : null}

      {!pending &&
      login?.kind !== "wait" &&
      login?.kind !== "unavailable" ? (
        <form
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            if (disabled || busy) return;
            const form = new FormData(event.currentTarget);
            event.currentTarget.reset();
            onStart({
              client_id: String(form.get("client_id")),
              client_secret: String(form.get("client_secret")),
            });
          }}
        >
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t("Client ID", "客户端 ID")}>
                <Input
                  name="client_id"
                  dir="ltr"
                  className="font-mono text-xs"
                  required
                  maxLength={512}
                  autoCapitalize="none"
                  spellCheck={false}
                  disabled={disabled || busy}
                />
              </FormField>
              <FormField
                label={t("Client secret", "客户端密钥")}
                hint={t(
                  "Use the secret from your application registration. You will enter it again for each test.",
                  "请使用应用注册时获得的密钥。每次测试都需要重新输入。",
                )}
              >
                <Input
                  name="client_secret"
                  type="password"
                  dir="ltr"
                  autoComplete="off"
                  required
                  maxLength={512}
                  disabled={disabled || busy}
                />
              </FormField>
            </div>
            <div>
              <Button type="submit" variant="secondary" size="sm" busy={busy} disabled={disabled}>
                {busy
                  ? t("Starting test…", "正在开始测试…")
                  : t("Start sign-in test", "开始登录测试")}
              </Button>
            </div>
          </FieldGroup>
        </form>
      ) : null}
    </section>
  );
}

export function IssuerDraftPanel({
  api,
  organization,
  teamName,
  disabled,
  manageConnection = false,
  handle,
  onBusy,
}: {
  api: TeamApi;
  organization: string;
  teamName: string;
  disabled: boolean;
  manageConnection?: boolean;
  handle: RefObject<IssuerDraftHandle | null>;
  onBusy: (busy: boolean) => void;
}) {
  const { t } = useLocale();
  const workflow = useRef<IssuerDraftActions | null>(null);
  const running = useRef(false);
  const connection = useRef<AuthConnectionHandle | null>(null);
  const [connectionBusy, setConnectionBusy] = useState(false);
  const typed = useRef(false);
  const [issuer, setIssuer] = useState("");
  const [busy, setBusy] = useState(true);
  const [receipt, setReceipt] = useState<"POST" | "DELETE">();
  const [review, setReview] = useState<
    { cancel: string } | { discard: true }
  >();
  const [failure, setFailure] = useState<unknown>();
  const [testFailure, setTestFailure] = useState<{
    error: unknown;
    start: boolean;
  }>();
  const [, tick] = useState(0);

  const current = workflow.current?.current;
  const pending = workflow.current?.pending;
  const login = workflow.current?.login;
  const blocked = disabled || busy || connectionBusy;

  useEffect(() => {
    onBusy(busy || connectionBusy);
  }, [busy, connectionBusy, onBusy]);

  useEffect(() => () => onBusy(false), [onBusy]);

  useEffect(() => {
    const actions = new IssuerDraftActions(api, organization);
    workflow.current = actions;
    handle.current = {
      hasLocalWork: () =>
        typed.current ||
        Boolean(actions.pending) ||
        Boolean(connection.current?.hasLocalWork()) ||
        (actions.login?.kind === "attempt" &&
          actions.login.attempt.status === "pending"),
    };
    running.current = true;
    setBusy(true);
    void actions
      .read()
      .catch((error: unknown) => {
        if (workflow.current === actions) setFailure(error);
      })
      .finally(() => {
        if (workflow.current === actions) {
          running.current = false;
          setBusy(false);
        }
      });
    return () => {
      workflow.current = null;
      actions.dispose();
      handle.current = null;
    };
  }, [api, organization, handle]);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => tick((value) => value + 1), 30_000);
    return () => window.clearInterval(timer);
  }, [pending]);

  useEffect(() => {
    const delay = workflow.current?.loginRemaining;
    if (!delay) return;
    const timer = window.setTimeout(
      () => tick((value) => value + 1),
      Math.ceil(delay),
    );
    return () => window.clearTimeout(timer);
  }, [login]);

  function updateIssuer(value: string) {
    typed.current = Boolean(value);
    setIssuer(value);
  }

  async function run(
    operation: "read" | "create" | "cancel" | "confirm" | "discard",
  ) {
    const actions = workflow.current;
    if (!actions || running.current || blocked) return;
    if (
      operation === "cancel" &&
      (!review ||
        !("cancel" in review) ||
        actions.current?.etag !== review.cancel)
    )
      return;
    if (operation === "discard" && !(review && "discard" in review)) return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    setTestFailure(undefined);
    setReview(undefined);
    if (operation !== "read") setReceipt(undefined);
    try {
      if (operation === "discard") actions.discard();
      else if (operation !== "read") {
        const method =
          operation === "confirm"
            ? actions.pending?.method
            : operation === "cancel"
              ? "DELETE"
              : "POST";
        if (operation === "create") await actions.create(issuer);
        else if (operation === "cancel") await actions.cancel();
        else await actions.confirm();
        if (workflow.current !== actions) return;
        setReceipt(method);
      }
      if (operation !== "read") updateIssuer("");
      const result = await actions.read();
      if (workflow.current === actions && result) updateIssuer("");
    } catch (error) {
      if (workflow.current === actions) {
        setFailure(error);
        if (actions.pending || actions.current === undefined) updateIssuer("");
      }
    } finally {
      if (workflow.current === actions) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  async function runTest(credentials?: DraftLoginCredentials) {
    const actions = workflow.current;
    if (!actions || running.current || blocked || !actions.current || review)
      return;
    running.current = true;
    setBusy(true);
    setTestFailure(undefined);
    try {
      if (credentials) await actions.startLogin(credentials);
      else await actions.readLogin();
    } catch (error) {
      if (workflow.current === actions && actions.login?.kind !== "wait")
        setTestFailure({ error, start: Boolean(credentials) });
    } finally {
      if (workflow.current === actions) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  function testFeedback({ error, start }: { error: unknown; start: boolean }) {
    if (error instanceof RequestFailure) {
      switch (error.code) {
        case "invalid_draft_client":
          return t(
            "Enter a Client ID and secret of at most 512 UTF-8 bytes each, without control characters.",
            "请输入客户端 ID 和密钥，每项最多 512 个 UTF-8 字节，且不能包含控制字符。",
          );
        case "organization.auth_provider_unavailable":
          return t(
            "Scoplen could not use this issuer’s discovery document. Check that the issuer is reachable and the application supports confidential OIDC sign-in.",
            "Scoplen 无法使用此签发方的发现文档。请检查签发方是否可达，以及应用是否支持机密 OIDC 登录。",
          );
        case "policy.denied":
          return t(
            "This session or issuer cannot run the test. Ask your deployment operator to check issuer trust and sign in again to obtain current permissions.",
            "当前会话或签发方无法运行测试。请联系部署运营人员检查签发方信任设置，并重新登录以取得当前权限。",
          );
        case "invalid_response":
        case "response_lost":
          if (!start)
            return t(
              "Could not verify the test result. Check it again from this tab.",
              "无法验证测试结果。请在此标签页重新查看。",
            );
      }
    }
    return requestFeedback(error, t);
  }

  const failureMessage =
    failure instanceof RequestFailure && failure.code === "invalid_draft_issuer"
      ? t(
          "Enter an HTTPS issuer with its exact path. Remove any credentials, query or fragment and keep it within 2,048 UTF-8 bytes.",
          "请输入带有精确路径的 HTTPS 签发方地址。请移除凭据、查询参数及片段，并将长度限制在 2,048 个 UTF-8 字节内。",
        )
      : failure instanceof RequestFailure && failure.status === 403
        ? t(
            "Access denied. Ask a team owner to check your role and the team policy. If your access has changed, lock this tab and sign in again.",
            "访问被拒绝。请联系团队所有者检查您的角色和团队策略。若权限已变更，请锁定此标签页并重新登录。",
          )
        : failure instanceof RequestFailure &&
            failure.code === "invalid_response" &&
            !failure.changed
          ? t(
              "The server's current draft response could not be verified. Read it again before making a change.",
              "无法验证服务器返回的当前草案。请重新读取后再进行更改。",
            )
          : requestFeedback(failure, t);

  return (
    <Card aria-labelledby="issuer-draft-heading" aria-busy={busy || connectionBusy}>
      <CardHeader>
        <CardTitle>
          <span id="issuer-draft-heading">
            {t("Connect Plystra Auth", "连接 Plystra Auth")}
          </span>
        </CardTitle>
        <Badge variant="outline">OIDC Federation</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="select-text m-0 text-sm text-muted-foreground">
          {t(
            "Use your existing Auth instance to prepare and test an enterprise sign-in connection. Teams can keep using Scoplen accounts during setup.",
            "使用已有的 Auth 实例准备并测试企业登录连接。设置期间，团队可以继续使用 Scoplen 账号。",
          )}
        </p>

        {receipt ? (
          <Alert variant="info" role="status">
            <AlertDescription>
              {receipt === "POST"
                ? t("The original save was confirmed.", "原保存操作已确认。")
                : t(
                    "The original cancellation was confirmed.",
                    "原取消操作已确认。",
                  )}
            </AlertDescription>
          </Alert>
        ) : null}

        {failure !== undefined ? (
          <Alert variant="destructive" role="alert">
            <AlertDescription className="select-text">
              {failureMessage}
            </AlertDescription>
          </Alert>
        ) : null}

        {!busy && current ? <DraftDetail draft={current} /> : null}

        {!busy && current && !pending && !review && !disabled ? (
          <DraftRegistration
            key={`${organization}:${current.id}:${api.transport.origin}`}
            origin={api.transport.origin}
            issuer={current.data.issuer}
          />
        ) : null}

        {manageConnection ? (
          <AuthConnectionPanel
            api={api}
            organization={organization}
            draft={current && !pending && !review ? current : undefined}
            disabled={disabled || busy || Boolean(review) || Boolean(pending)}
            handle={connection}
            onBusy={setConnectionBusy}
          />
        ) : null}

        {current && !pending && !review ? (
          <>
            {testFailure ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription className="select-text">
                  {testFeedback(testFailure)}
                </AlertDescription>
              </Alert>
            ) : null}
            <DraftLoginPanel
              key={current.id}
              login={login}
              busy={busy}
              disabled={disabled || connectionBusy}
              onStart={(credentials) => void runTest(credentials)}
              onRead={() => void runTest()}
            />
          </>
        ) : null}

        {!busy && current === null ? (
          <p className="m-0 text-xs text-muted-foreground">
            {t(
              "No draft is visible to this session in the selected team.",
              "本会话在所选团队中没有可见的草案。",
            )}
          </p>
        ) : null}

        {!busy && current === undefined ? (
          <p className="m-0 text-xs text-muted-foreground">
            {t("Current draft status is unknown.", "当前草案状态未知。")}
          </p>
        ) : null}

        {!busy && current === null && !pending ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void run("create");
            }}
          >
            <FieldGroup>
              <FormField
                label={t("Auth instance issuer URL", "Auth 实例地址（issuer）")}
                hint={t(
                  "Include the tenant path and trailing slash exactly as supplied.",
                  "请按提供的原样包含租户路径及末尾斜杠。",
                )}
              >
                <Input
                  type="text"
                  inputMode="url"
                  className="font-mono text-xs"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoComplete="off"
                  dir="ltr"
                  required
                  maxLength={2048}
                  disabled={blocked}
                  value={issuer}
                  onChange={(event) => updateIssuer(event.target.value)}
                />
              </FormField>
              <div>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={blocked || !issuer}
                >
                  {t("Save draft", "保存草案")}
                </Button>
              </div>
            </FieldGroup>
          </form>
        ) : null}

        {pending ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-col gap-3">
              <p className="m-0 font-semibold">
                {t("Original operation awaiting confirmation", "原操作待确认")}
              </p>
              <p className="m-0">
                {t(
                  "Only this sign-in can confirm the original request within 24 hours. Reading the current draft cannot establish the earlier outcome.",
                  "原请求只能在 24 小时内用本次登录确认。查看当前草案无法证明此前操作的结果。",
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={blocked || !workflow.current?.canConfirm}
                  onClick={() => void run("confirm")}
                >
                  {t("Confirm original operation", "确认原操作")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={blocked}
                  onClick={() => setReview({ discard: true })}
                >
                  {t("Discard confirmation data", "丢弃确认数据")}
                </Button>
              </div>
              {!workflow.current?.canConfirm ? (
                <p className="m-0 font-medium">
                  {t(
                    "The original confirmation window has closed. Discard the confirmation data to review the current draft.",
                    "原操作的确认期限已结束。请丢弃确认数据并审阅当前草案。",
                  )}
                </p>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={blocked}
            onClick={() => void run("read")}
          >
            {t("Read current draft", "查看当前草案")}
          </Button>
          {current && !pending && !review ? (
            <Button
              variant="destructive"
              size="sm"
              disabled={blocked}
              onClick={() => setReview({ cancel: current.etag })}
            >
              {t("Review cancellation", "审阅取消操作")}
            </Button>
          ) : null}
        </div>

        {review ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-col gap-3">
              {"cancel" in review && current?.etag === review.cancel ? (
                <>
                  <p className="m-0 font-semibold">
                    {t("Cancel this issuer draft?", "取消此签发方草案？")}
                  </p>
                  <p className="m-0">
                    {t(
                      `Review the issuer and generation above for ${teamName} before cancelling.`,
                      `取消前，请核对上方显示的团队“${teamName}”的签发方及草案版本。`,
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      autoFocus
                      disabled={blocked}
                      onClick={() => setReview(undefined)}
                    >
                      {t("Keep draft", "保留草案")}
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={blocked}
                      onClick={() => void run("cancel")}
                    >
                      {t("Cancel this draft", "取消此草案")}
                    </Button>
                  </div>
                </>
              ) : "discard" in review ? (
                <>
                  <p className="m-0 font-semibold">
                    {t(
                      "Discard the original confirmation?",
                      "丢弃原操作的确认数据？",
                    )}
                  </p>
                  <p className="m-0">
                    {t(
                      "The operation may already have completed. Discarding loses the original request and reads the current draft again.",
                      "操作可能已经完成。丢弃后将失去原请求，并重新读取当前草案。",
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      autoFocus
                      disabled={blocked}
                      onClick={() => setReview(undefined)}
                    >
                      {t("Keep confirmation", "保留确认数据")}
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={blocked}
                      onClick={() => void run("discard")}
                    >
                      {t("Discard and read draft", "丢弃并读取草案")}
                    </Button>
                  </div>
                </>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
