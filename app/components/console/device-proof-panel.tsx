// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChoiceSelect } from "~/components/scoplen/choice-select";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { useLocale } from "~/lib/locale";
import { DeviceProofActions } from "~/lib/protocol/device-proof";
import { requestFeedback } from "~/lib/protocol/feedback";
import type {
  OrganizationLinkConnection,
  OrganizationMemberLink,
} from "~/lib/protocol/generated/api";
import { RequestFailure, type TeamApi } from "~/lib/protocol/team";
import { ProviderSignInLink } from "./provider-sign-in-link";

export type DeviceProofActivity = { busy: boolean; pending: boolean; verified?: boolean };

export function DeviceProofPanel({
  api,
  link,
  connection,
  checking,
  disabled,
  onActivity,
}: {
  api: TeamApi;
  link: OrganizationMemberLink;
  connection: OrganizationLinkConnection;
  checking: boolean;
  disabled: boolean;
  onActivity: (activity: DeviceProofActivity) => void;
}) {
  const { t, language } = useLocale();
  const heading = useId();
  const controller = useRef<DeviceProofActions | null>(null);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [selected, select] = useState("");
  const [failure, setFailure] = useState<unknown>();
  const [notice, setNotice] = useState("");
  const [, refresh] = useState(0);
  const actions = controller.current;
  const attempt = actions?.attempt;
  const page = actions?.page;
  const wait = actions?.waitRemaining ?? 0;
  const remaining = actions?.remaining ?? 0;
  const requestExpired = actions?.requestExpired;
  const expires = attempt?.data.proof_expires_at;
  const validity = actions?.proofRemaining ?? 0;
  const pending = remaining > 0 || wait > 0;
  const verified = validity > 0 && attempt?.data.device_id === selected;
  const blocked = disabled || busy;
  const generation = api.transport.sessionGeneration;

  useLayoutEffect(() => {
    const current = new DeviceProofActions(api, link, connection);
    controller.current = current;
    setBusy(false);
    select("");
    setFailure(undefined);
    setNotice("");
    refresh((n) => n + 1);
    return () => {
      current.dispose();
      controller.current = null;
      running.current = false;
      onActivity({ busy: false, pending: false });
    };
  }, [api, api.accountId, api.transport.origin, connection, generation, link, onActivity]);

  useLayoutEffect(() => {
    onActivity({ busy, pending, verified });
  }, [busy, onActivity, pending, verified]);

  useEffect(() => {
    const deadline = Math.min(
      remaining || Infinity,
      wait || Infinity,
      validity || Infinity,
    );
    if (!Number.isFinite(deadline)) return;
    const update = () => refresh((n) => n + 1);
    const timer = window.setTimeout(update, Math.ceil(deadline));
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    window.addEventListener("focus", update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
      window.removeEventListener("focus", update);
    };
  }, [remaining, wait, validity]);

  async function run(
    action: (current: DeviceProofActions) => Promise<void>,
    message = "",
  ) {
    const current = controller.current;
    if (!current || disabled || running.current) return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    setNotice("");
    try {
      await action(current);
      if (controller.current === current) setNotice(message);
    } catch (error) {
      if (controller.current === current) setFailure(error);
    } finally {
      if (controller.current === current) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  function choose(device: string) {
    if (device !== selected) controller.current?.discardResult();
    select(device);
  }

  function load(next: boolean) {
    choose("");
    void run((current) => current.devices(next));
  }

  if (checking) return null;

  return (
    <section
      className="flex min-w-0 flex-col gap-3 border-t border-border pt-3"
      aria-labelledby={heading}
      aria-busy={busy}
    >
      <h3 id={heading} className="m-0 text-sm font-medium">
        {t("Device sign-in", "设备登录")}
      </h3>
      {!pending ? (
        <>
          {page && page.items.length > 0 ? (
            <ChoiceSelect
              label={t("Enrolled device", "已登记设备")}
              placeholder={t("Choose a device", "选择设备")}
              disabled={blocked}
              value={selected}
              onChange={choose}
              options={page.items.map((device) => ({
                id: device.id,
                label: device.display_name || t("Unnamed device", "未命名设备"),
                detail: device.id,
              }))}
            />
          ) : (
            <p className="m-0 text-sm text-muted-foreground" role="status">
              {page
                ? t(
                    "Enroll a device in Scoplen, then refresh this list.",
                    "请在 Scoplen 登记设备，然后刷新列表。",
                  )
                : t(
                    "Verify one enrolled device with your linked identity.",
                    "使用已关联的身份验证一台已登记的设备。",
                  )}
            </p>
          )}
          {selected ? (
            <bdi dir="ltr" className="select-text font-mono text-xs break-all">
              {selected}
            </bdi>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {page && page.items.length > 0 ? (
              <Button
                variant="primary"
                size="sm"
                disabled={blocked || !selected}
                onClick={() => void run((current) => current.start(selected))}
              >
                {t("Start device sign-in", "开始设备登录")}
              </Button>
            ) : null}
            <Button size="sm" disabled={blocked} onClick={() => load(false)}>
              {page
                ? t("Refresh devices", "刷新设备")
                : t("Show enrolled devices", "查看已登记设备")}
            </Button>
            {page?.next_cursor ? (
              <Button size="sm" disabled={blocked} onClick={() => load(true)}>
                {t("Next devices", "下一页设备")}
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
      {busy ? (
        <p role="status" className="m-0 text-sm">
          {t("Contacting Scoplen…", "正在连接 Scoplen…")}
        </p>
      ) : null}
      {wait > 0 ? (
        <p role="status" className="m-0 text-sm">
          {t(
            "A device sign-in may already be open. Wait up to five minutes before trying again.",
            "可能已有设备登录正在进行。请最多等待五分钟后重试。",
          )}
        </p>
      ) : null}
      {attempt?.data.status === "pending" ? (
        <>
          <bdi dir="ltr" className="select-text font-mono text-xs break-all">
            {attempt.data.device_id}
          </bdi>
          <p role="status" className="m-0 text-sm">
            {t("Complete sign-in by", "登录截止时间")}{" "}
            <time dateTime={attempt.data.expires_at}>
              {new Date(attempt.data.expires_at).toLocaleString(language)}
            </time>
            {t(". ", "。")}
            {t(
              "Sign in with the provider in a separate tab, then check the result here.",
              "请在另一个标签页登录身份提供方，再返回此处查看结果。",
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {attempt.url && !blocked ? (
              <ProviderSignInLink href={attempt.url} variant="primary">
                {t("Open provider sign-in", "打开身份提供方登录")}
              </ProviderSignInLink>
            ) : null}
            <Button
              size="sm"
              disabled={blocked}
              onClick={() => void run((current) => current.status())}
            >
              {t("Check sign-in result", "查看登录结果")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={blocked}
              onClick={() =>
                void run(
                  (current) => current.abandon(),
                  t("Device sign-in abandoned.", "已放弃设备登录。"),
                )
              }
            >
              {t("Abandon sign-in", "放弃登录")}
            </Button>
          </div>
        </>
      ) : null}
      {requestExpired ? (
        <p role="status" className="m-0 text-sm">
          {t(
            "The device sign-in request expired. Sign in with your Scoplen password again, then start a new request.",
            "设备登录请求已过期。请重新使用 Scoplen 密码登录，然后发起新请求。",
          )}
        </p>
      ) : null}
      {attempt && attempt.data.device_id === selected && expires ? (
        <p role="status" className="m-0 text-sm">
          {validity ? (
            <>
              {t("Device sign-in verified until", "设备登录已验证，有效期至")}{" "}
              <time dateTime={expires}>
                {new Date(expires).toLocaleString(language)}
              </time>
            </>
          ) : (
            t(
              "Device sign-in expired. Sign in again.",
              "设备登录证明已过期，请重新登录。",
            )
          )}
        </p>
      ) : null}
      {attempt?.data.status === "failed" &&
      attempt.data.device_id === selected ? (
        <p role="status" className="m-0 text-sm">
          {t(
            "Device sign-in failed. Review the selected device and try again.",
            "设备登录失败。请核对所选设备后重试。",
          )}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="m-0 text-sm">
          {notice}
        </p>
      ) : null}
      {failure !== undefined && !wait &&
      !(requestExpired && failure instanceof RequestFailure &&
        failure.code === "invalid_response" && !failure.changed) ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            {failure instanceof RequestFailure &&
            failure.code === "policy.denied"
              ? t(
                  "Sign in again with your Scoplen password and start within five minutes.",
                  "请重新使用 Scoplen 密码登录，并在五分钟内开始。",
                )
              : requestFeedback(failure, t)}
          </AlertDescription>
        </Alert>
      ) : null}
    </section>
  );
}
