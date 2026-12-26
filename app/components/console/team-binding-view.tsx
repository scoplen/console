// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChoiceSelect } from "~/components/scoplen/choice-select";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "~/components/ui/card";
import { FieldGroup } from "~/components/ui/field";
import { useLocale } from "~/lib/locale";
import type {
  HostedTeamBindingAttempt,
  OrganizationPage,
  OrganizationResource,
} from "~/lib/protocol/generated/api";
import { RequestFailure, type TeamApi } from "~/lib/protocol/team";
import { approveTeamBinding, reviewTeamBinding } from "~/lib/protocol/team-binding";
import type { BindingHost } from "~/lib/team-frame";
import { ConsoleHeader, type ConsoleHeaderProps } from "./console-header";

type Translate = (en: string, zh: string) => string;
type Review = {
  organization: OrganizationResource;
  attempt: HostedTeamBindingAttempt;
  needsCheck: boolean;
};

function failureMessage(error: unknown, t: Translate) {
  if (error instanceof RequestFailure) {
    if (error.status === 404) {
      return t(
        "This binding request is unavailable. Return to your hosting service to reopen it.",
        "此绑定请求不可用。请返回托管服务重新打开。",
      );
    }
    if (error.status === 403) {
      return t(
        "Only a current Owner with permission to manage this organization can confirm the request.",
        "只有拥有组织管理权限的当前所有者才能确认此请求。",
      );
    }
    if (error.status === 401 || error.code === "sign_in_required") {
      return t(
        "This session could not be verified. Lock this tab and sign in again to review the request.",
        "无法验证此会话。请锁定标签页并重新登录以审阅请求。",
      );
    }
    if (error.changed) {
      return t(
        "Scoplen could not confirm the result. Check this same request before trying again.",
        "Scoplen 无法确认结果。请先检查这次请求的状态，再尝试确认。",
      );
    }
  }
  return t(
    "This request could not be completed. Try again when the deployment is available.",
    "暂时无法完成请求。请在部署恢复可用后重试。",
  );
}

function BindingFrame({
  children,
  sessionControls,
  embedded,
}: {
  children: ReactNode;
  sessionControls?: ConsoleHeaderProps["sessionControls"];
  embedded?: boolean;
}) {
  const { t } = useLocale();
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <ConsoleHeader
        contextLabel={t("Team binding", "团队绑定")}
        sessionControls={sessionControls}
      />
      <main className={embedded
        ? "mx-auto w-full max-w-2xl"
        : "mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 lg:py-12"}>
        {children}
      </main>
    </div>
  );
}

export function TeamBindingUnavailable() {
  const { t } = useLocale();
  return (
    <BindingFrame>
      <Card>
        <CardHeader className="grid-cols-1">
          <h1 className="ui-display m-0 text-2xl">
            {t("Binding request unavailable", "绑定请求不可用")}
          </h1>
          <CardDescription>
            {t(
              "Return to your hosting service and reopen the team binding request.",
              "请返回托管服务，重新打开团队绑定请求。",
            )}
          </CardDescription>
        </CardHeader>
      </Card>
    </BindingFrame>
  );
}

export function TeamBindingView({
  api,
  attempt,
  bindingHost,
  session,
  onLock,
  onSignOut,
}: {
  api: TeamApi;
  attempt: string;
  bindingHost?: BindingHost;
  session: {
    busy: boolean;
    blocked: boolean;
    expired: boolean;
    retryBlocked?: boolean;
    message: string;
  };
  onLock: () => void;
  onSignOut: () => void;
}) {
  const { t, language } = useLocale();
  const [directory, setDirectory] = useState<OrganizationPage>();
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState("");
  const [review, setReview] = useState<Review>();
  const [failure, setFailure] = useState<{ error: unknown }>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(false);
  const signOutFeedback = useRef<HTMLParagraphElement>(null);
  const reviewDetails = useRef<HTMLDListElement>(null);
  const bindingResult = useRef<HTMLDivElement>(null);
  const blocked = session.blocked || session.busy;
  const owners = directory?.items.filter((item) =>
    item.data.membership.roles.includes("owner"),
  ) ?? [];
  const organization = owners.find((item) => item.id === selected);

  useLayoutEffect(() => {
    if (session.busy || busy) return;
    if (session.message || failure) signOutFeedback.current?.focus();
    else if (review) (bindingResult.current ?? reviewDetails.current)?.focus();
  }, [session.message, session.busy, failure, review, busy]);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (session.blocked) return;
    let active = true;
    void (async () => {
      try {
        await api.profile();
        if (!active) return;
        const page = await api.organizations();
        if (active) setDirectory(page);
      } catch (error) {
        if (active) setFailure({ error });
      }
    })();
    return () => { active = false; };
  }, [api, revision, session.blocked]);

  async function run(action: () => Promise<void>) {
    if (blocked || running.current) return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      await action();
    } catch (error) {
      if (mounted.current) setFailure({ error });
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function loadMore() {
    const cursor = directory?.next_cursor;
    if (!cursor) return;
    void run(async () => {
      const page = await api.organizations(cursor);
      if (mounted.current) {
        setDirectory({
          items: [...directory.items, ...page.items],
          next_cursor: page.next_cursor,
        });
      }
    });
  }

  function readReview() {
    const target = review?.organization ?? organization;
    if (!target) return;
    void run(async () => {
      const result = await reviewTeamBinding(
        api.transport,
        target.id,
        attempt,
        review?.attempt,
      );
      if (!mounted.current) return;
      if (bindingHost && result.hosting_origin !== bindingHost.origin) {
        throw new RequestFailure("invalid_response", 200);
      }
      setReview({ organization: target, attempt: result, needsCheck: false });
      if (result.status !== "pending") bindingHost?.notify(result);
    });
  }

  function confirm() {
    if (!review || review.needsCheck || review.attempt.status !== "pending") {
      return;
    }
    const original = review;
    void run(async () => {
      setReview({ ...original, needsCheck: true });
      try {
        const result = await approveTeamBinding(
          api.transport,
          original.organization.id,
          original.attempt,
        );
        if (mounted.current) {
          setReview({ ...original, attempt: result, needsCheck: false });
          bindingHost?.notify(result);
        }
      } catch (error) {
        if (mounted.current && error instanceof RequestFailure && !error.changed) {
          setReview(original);
        }
        throw error;
      }
    });
  }

  const disabled = blocked || busy;
  const status = review?.attempt.status;
  const unavailable = failure?.error instanceof RequestFailure &&
    [401, 403, 404].includes(failure.error.status);
  const details = review && [
    [t("Organization", "组织"), review.organization.data.name],
    [t("Organization ID", "组织 ID"), review.organization.id],
    [t("Scoplen deployment", "Scoplen 部署"), review.attempt.deployment_origin],
    [t("Hosting service", "托管服务"), review.attempt.hosting_origin],
    [t("Hosting tenant", "托管租户"), review.attempt.hosting_tenant_id],
    [t("Allocation", "分配 ID"), review.attempt.allocation_id],
    [t("Expires", "到期时间"), new Date(review.attempt.expires_at).toLocaleString(language === "zh" ? "zh-CN" : "en")],
  ];
  return (
    <BindingFrame
      embedded={Boolean(bindingHost)}
      sessionControls={{
        busy: session.busy,
        lockDisabled: false,
        signOutDisabled: session.expired || session.retryBlocked || busy,
        lockLabel: t("Lock", "锁定"),
        signOutLabel: session.blocked ? t("Retry sign out", "重试退出") : t("Sign out", "退出登录"),
        onLock,
        onSignOut,
      }}
    >
      <Card className={bindingHost && "border-0 bg-transparent shadow-none"}>
        <CardHeader className={bindingHost ? "grid-cols-1 px-4 sm:px-6" : "grid-cols-1"}>
          <h1 className={bindingHost ? "ui-display m-0 text-xl" : "ui-display m-0 text-2xl"}>
            {t("Confirm team binding", "确认团队绑定")}
          </h1>
          {!bindingHost && <CardDescription>
            {t(
              "Confirm that the hosted allocation belongs to the selected Scoplen organization.",
              "请确认此托管分配归属于所选的 Scoplen 组织。",
            )}
          </CardDescription>}
        </CardHeader>
        <CardContent className={bindingHost ? "flex flex-col gap-4 px-4 sm:px-6" : "flex flex-col gap-4"}>
          {session.message || failure ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>
                <p className="m-0 wrap-anywhere" tabIndex={-1} ref={signOutFeedback}>
                  {session.message || failureMessage(failure?.error, t)}
                </p>
              </AlertDescription>
            </Alert>
          ) : null}
          {!review && !directory && !blocked
            ? failure
              ? <Button variant="secondary" className="self-start" onClick={() => {
                  setFailure(undefined);
                  setRevision((value) => value + 1);
                }}>{t("Retry", "重试")}</Button>
              : <p role="status">{t("Loading organizations…", "正在加载组织…")}</p>
            : null}
          {!review && directory && !blocked && (
            <>
              {owners.length ? (
                <form onSubmit={(event) => { event.preventDefault(); readReview(); }}>
                  <FieldGroup>
                    <ChoiceSelect
                      label={t("Organization", "组织")}
                      placeholder={t("Select an organization", "选择组织")}
                      wrap
                      value={selected}
                      options={owners.map(({ id, data }) => ({
                        id,
                        label: `${data.name} (${id.slice(-8)})`,
                        detail: id,
                      }))}
                      onChange={(id) => {
                        setSelected(id);
                        setFailure(undefined);
                      }}
                      disabled={disabled}
                    />
                    <Button type="submit" variant="primary" className="self-start" disabled={disabled || !organization}>
                      {t("Review binding", "审阅绑定")}
                    </Button>
                  </FieldGroup>
                </form>
              ) : directory.next_cursor ? (
                <p>{t(
                  "There are no organizations you own on this page.",
                  "本页没有您拥有的组织。",
                )}</p>
              ) : (
                <Alert>
                  <AlertTitle>{t("Owner access is required", "需要所有者权限")}</AlertTitle>
                  <AlertDescription>
                    {bindingHost ? t("Sign out and use the organization Owner’s Scoplen Account.", "请退出登录，改用组织所有者的 Scoplen 账号。") : (
                      <>
                        {t("Open the team console to create or check your organization, then reopen this request from the hosting service.", "请打开团队控制台创建或检查您的组织，再从托管服务重新打开绑定请求。")}{" "}
                        <a href="/" className="underline">{t("Open team console", "打开团队控制台")}</a>
                      </>
                    )}
                  </AlertDescription>
                </Alert>
              )}
              {directory.next_cursor ? (
                <Button variant="secondary" disabled={disabled} className="self-start" onClick={loadMore}>
                  {t("Load more organizations", "加载更多组织")}
                </Button>
              ) : null}
            </>
          )}
          {review && details && !session.blocked && !unavailable && (
            <>
              <dl
                ref={reviewDetails}
                tabIndex={-1}
                className="m-0 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]"
              >
                {details.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="font-medium text-muted-foreground">{label}</dt>
                    <dd className="m-0 min-w-0 break-all">{value}</dd>
                  </div>
                ))}
              </dl>
              {status === "approved" || status === "redeemed" ? (
                <>
                  <div ref={bindingResult} tabIndex={-1}>
                    <Alert variant="info">
                      <AlertTitle>
                        {status === "approved"
                          ? t("Binding approved in Scoplen", "Scoplen 已确认绑定")
                          : t("Hosting service received the confirmation", "托管服务已收到确认")}
                      </AlertTitle>
                      <AlertDescription>
                        {bindingHost
                          ? status === "approved"
                            ? t("Finish binding on this page before signing out.", "请在本页完成绑定后再退出登录。")
                            : t("Check the final status on this page.", "请在本页查看最终状态。")
                          : status === "approved"
                          ? t("Return to your hosting service to finish the binding before signing out. Check here to see whether it received your confirmation.", "请在退出登录前返回托管服务完成绑定。您可以在这里检查托管服务是否已收到确认。")
                          : t("Return to your hosting service to check the final binding status.", "请返回托管服务查看最终绑定结果。")}
                      </AlertDescription>
                    </Alert>
                  </div>
                  {status === "approved" ? (
                    <Button variant="secondary" className="self-start" busy={busy} disabled={blocked} onClick={readReview}>
                      {t("Check confirmation", "检查确认结果")}
                    </Button>
                  ) : null}
                </>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {review.needsCheck ? (
                    <Button variant="primary" disabled={disabled} onClick={readReview}>
                      {t("Check confirmation", "检查确认结果")}
                    </Button>
                  ) : (
                    <>
                      <Button variant="primary" disabled={disabled} onClick={confirm}>
                        {t("Approve binding", "确认绑定")}
                      </Button>
                      <Button variant="secondary" disabled={disabled} onClick={() => {
                        setReview(undefined);
                        setFailure(undefined);
                      }}>
                        {t("Change organization", "更换组织")}
                      </Button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </BindingFrame>
  );
}
