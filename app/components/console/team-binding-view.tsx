// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "~/components/ui/card";
import { FieldGroup, FormField } from "~/components/ui/field";
import { useLocale } from "~/lib/locale";
import type {
  HostedTeamBindingAttempt,
  OrganizationPage,
  OrganizationResource,
} from "~/lib/protocol/generated/api";
import { RequestFailure, type TeamApi } from "~/lib/protocol/team";
import { approveTeamBinding, reviewTeamBinding } from "~/lib/protocol/team-binding";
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
}: {
  children: ReactNode;
  sessionControls?: ConsoleHeaderProps["sessionControls"];
}) {
  const { t } = useLocale();
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <ConsoleHeader
        contextLabel={t("Team binding", "团队绑定")}
        sessionControls={sessionControls}
      />
      <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 lg:py-12">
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
  session,
  onLock,
  onSignOut,
}: {
  api: TeamApi;
  attempt: string;
  session: { busy: boolean; blocked: boolean; expired: boolean; message: string };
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
  const blocked = session.blocked || session.busy;
  const owners = directory?.items.filter((item) =>
    item.data.membership.roles.includes("owner"),
  ) ?? [];
  const organization = owners.find((item) => item.id === selected);

  useEffect(() => {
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
      if (mounted.current) {
        setReview({ organization: target, attempt: result, needsCheck: false });
      }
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
  const details = review && [
    [t("Organization", "组织"), review.organization.data.name],
    [t("Organization ID", "组织 ID"), review.organization.id],
    [t("Hosting service", "托管服务"), review.attempt.hosting_origin],
    [t("Hosting tenant", "托管租户"), review.attempt.hosting_tenant_id],
    [t("Allocation", "分配 ID"), review.attempt.allocation_id],
    [t("Expires", "到期时间"), new Date(review.attempt.expires_at).toLocaleString(language === "zh" ? "zh-CN" : "en")],
  ];
  return (
    <BindingFrame
      sessionControls={{
        busy: session.busy,
        lockDisabled: disabled,
        signOutDisabled: session.expired || busy,
        lockLabel: t("Lock", "锁定"),
        signOutLabel: session.blocked ? t("Retry sign out", "重试退出") : t("Sign out", "退出登录"),
        onLock,
        onSignOut,
      }}
    >
      <Card>
        <CardHeader className="grid-cols-1">
          <h1 className="ui-display m-0 text-2xl">
            {t("Confirm team binding", "确认团队绑定")}
          </h1>
          <CardDescription>
            {t(
              "Confirm that the hosted allocation belongs to the selected Scoplen organization.",
              "请确认此托管分配归属于所选的 Scoplen 组织。",
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {session.message || failure ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>
                {session.message || failureMessage(failure?.error, t)}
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
                    <FormField label={t("Organization", "组织")} htmlFor="binding-organization">
                      <select
                        id="binding-organization"
                        value={selected}
                        onChange={(event) => {
                          setSelected(event.currentTarget.value);
                          setFailure(undefined);
                        }}
                        disabled={disabled}
                        required
                        className="ui-select h-10 w-full px-3 text-sm"
                      >
                        <option value="">{t("Select an organization", "选择组织")}</option>
                        {owners.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.data.name} ({item.id.slice(-8)})
                          </option>
                        ))}
                      </select>
                    </FormField>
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
                    {t("Open the team console to create or check your organization, then reopen this request from the hosting service.", "请打开团队控制台创建或检查您的组织，再从托管服务重新打开绑定请求。")}{" "}
                    <a href="/" className="underline">{t("Open team console", "打开团队控制台")}</a>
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
          {review && details && !session.blocked && (
            <>
              <dl className="m-0 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
                {details.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="font-medium text-muted-foreground">{label}</dt>
                    <dd className="m-0 min-w-0 break-all">{value}</dd>
                  </div>
                ))}
              </dl>
              {status === "approved" || status === "redeemed" ? (
                <Alert variant="info" role="status">
                  <AlertTitle>{t("Binding approved in Scoplen", "Scoplen 已确认绑定")}</AlertTitle>
                  <AlertDescription>
                    {status === "approved"
                      ? t("Return to your hosting service to finish the binding before signing out.", "请在退出前返回托管服务完成绑定。")
                      : t("The hosting service has received the confirmation. Return there to check the result.", "托管服务已取得确认。请返回托管服务查看结果。")}
                  </AlertDescription>
                </Alert>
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
