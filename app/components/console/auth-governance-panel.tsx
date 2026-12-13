// SPDX-License-Identifier: AGPL-3.0-only
import { useId, useState } from "react";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { FieldGroup, FormField } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { useLocale } from "~/lib/locale";
import type {
  AuthConnectionResource,
  OrganizationAuthGovernanceSetting,
} from "~/lib/protocol/generated/api";
import { useSshAccessNotice } from "./ssh-access-notice";

export function AuthGovernancePanel({
  connection,
  setting,
  disabled,
  onRead,
  onEnable,
  onDisable,
}: {
  connection: AuthConnectionResource | null | undefined;
  setting: OrganizationAuthGovernanceSetting | null | undefined;
  disabled: boolean;
  onRead: () => void;
  onEnable: (revision: string, key: string) => void;
  onDisable: (revision: string) => void;
}) {
  const { t } = useLocale();
  const sshAccess = useSshAccessNotice();
  const heading = useId();
  const field = useId();
  const [review, setReview] = useState<"enable" | "disable">();
  const active = connection?.data.status === "active" ? connection : undefined;
  const armed =
    setting?.status === "enabled" || setting?.status === "needs_review";
  const needsReview =
    armed &&
    (setting.status === "needs_review" ||
      active?.id !== setting.connection_revision);

  return (
    <section
      className="flex min-w-0 flex-col gap-3 border-t border-border pt-3"
      aria-labelledby={heading}
    >
      <h4 id={heading} className="m-0 text-sm font-medium">
        {t("SSH certificate governance", "SSH 证书治理")}
      </h4>
      <p role="status" className="m-0 text-sm text-muted-foreground">
        {setting === undefined
          ? t(
              "Read the current requirement before changing it.",
              "请先查看当前要求，再进行更改。",
            )
          : needsReview
            ? t(
                "EvenRel is still required. Review the connection and key to restore certificate issuance.",
                "仍需 EvenRel 授权。请核对连接和密钥，以恢复证书签发。",
              )
            : armed
              ? t(
                  "Issuing or recovering a certificate requires a current EvenRel decision.",
                  "签发证书和恢复回执都需要 EvenRel 的实时授权。",
                )
              : t(
                  "Certificate issuance uses the team's local policy.",
                  "证书签发使用团队的本地策略。",
                )}
      </p>
      {armed || review === "enable" ? (
        <p className="m-0 text-sm wrap-anywhere">
          {t(
            "When EvenRel is required, denial blocks new certificates and receipt recovery. It leaves team membership active and adds no certificates to the key revocation list (KRL).",
            "需要 EvenRel 授权时，拒绝授权会阻止签发新证书和恢复回执。团队成员资格仍然有效，已签发的证书不会因此加入密钥撤销列表（KRL）。",
          )}{" "}
          {sshAccess}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={disabled}
          onClick={() => {
            setReview(undefined);
            onRead();
          }}
        >
          {t("Read governance status", "查看治理状态")}
        </Button>
        {!review && setting !== undefined && active ? (
          <Button
            size="sm"
            disabled={disabled}
            onClick={() => setReview("enable")}
          >
            {armed
              ? t("Review governance key", "核对治理密钥")
              : t("Review requirement", "核对授权要求")}
          </Button>
        ) : null}
        {!review && armed ? (
          <Button
            size="sm"
            variant="destructive"
            disabled={disabled}
            onClick={() => setReview("disable")}
          >
            {t("Review removal", "核对移除授权要求")}
          </Button>
        ) : null}
      </div>
      {review === "enable" && active && setting !== undefined ? (
        <form
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            if (disabled) return;
            const form = event.currentTarget;
            const credential = form.elements.namedItem(
              "api_key",
            ) as HTMLInputElement;
            const key = credential.value;
            form.reset();
            setReview(undefined);
            onEnable(active.id, key);
          }}
        >
          <FieldGroup>
            <p className="m-0 text-sm break-words">
              {t(
                "Use a dedicated application API key restricted to the Space below. If EvenRel is unavailable, governed certificates cannot be issued or recovered.",
                "请使用仅限下方 Space 的专用应用 API 密钥。EvenRel 不可用时，受治理的证书无法签发或恢复。",
              )}
              <bdi dir="ltr" className="mt-1 block font-mono text-xs break-all">
                {active.data.space_id}
              </bdi>
            </p>
            <FormField
              htmlFor={field}
              label={t("Dedicated EvenRel API key", "EvenRel 专用 API 密钥")}
            >
              <Input
                id={field}
                name="api_key"
                type="password"
                required
                disabled={disabled}
                maxLength={1024}
                autoComplete="off"
                spellCheck={false}
                dir="ltr"
              />
            </FormField>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                type="submit"
                variant="primary"
                disabled={disabled}
              >
                {armed
                  ? t("Update key", "更新密钥")
                  : t("Require EvenRel", "要求 EvenRel 授权")}
              </Button>
              <Button
                size="sm"
                disabled={disabled}
                onClick={() => setReview(undefined)}
              >
                {t("Cancel", "取消")}
              </Button>
            </div>
          </FieldGroup>
        </form>
      ) : null}
      {review === "disable" && armed ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-col gap-3">
            {t(
              "New certificate requests will use the team's local policy. The team audit log records this change.",
              "新的证书请求将使用团队的本地策略。此操作会记录在团队审计日志中。",
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={disabled}
                onClick={() => setReview(undefined)}
              >
                {t("Keep requirement", "保留授权要求")}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={disabled}
                onClick={() => {
                  setReview(undefined);
                  onDisable(setting.revision);
                }}
              >
                {t("Remove requirement", "移除授权要求")}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
    </section>
  );
}
