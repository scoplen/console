// SPDX-License-Identifier: AGPL-3.0-only
import { X } from "lucide-react";
import { useRef } from "react";
import { Button } from "~/components/ui/button";
import { useLocale } from "~/lib/locale";

export type SetupStep = "invite" | "issuer" | "agent";

export function TeamSetupChecklist({
  hidden,
  onChange,
  onInvite,
  disabled,
}: {
  hidden: SetupStep[];
  onChange: (hidden: SetupStep[]) => void;
  onInvite: () => void;
  disabled: boolean;
}) {
  const { t } = useLocale();
  const toggle = useRef<HTMLButtonElement>(null);
  const steps = [
    {
      id: "invite",
      title: t("Invite teammates", "邀请团队成员"),
      detail: t(
        "Invite existing Scoplen accounts by username and choose their roles.",
        "通过用户名邀请已有的 Scoplen 账号，并选择成员角色。",
      ),
      open: onInvite,
    },
    {
      id: "issuer",
      title: t("Set up EvenRel sign-in", "设置 EvenRel 登录"),
      detail: t(
        "Prepare and test enterprise sign-in. Only a team owner can activate the connection.",
        "准备并测试企业登录。仅团队所有者可以启用连接。",
      ),
      open: () => {
        const issuer = document.getElementById("issuer-draft-heading");
        issuer?.focus({ preventScroll: true });
        issuer?.scrollIntoView?.({ block: "start" });
      },
    },
    {
      id: "agent",
      title: t("Plan host agent installation", "规划主机代理安装"),
      detail: t(
        "Check agent availability with each host administrator. Direct SSH works without an agent.",
        "请与主机管理员确认代理是否可用。SSH 直连无需安装代理。",
      ),
      open: undefined,
    },
  ] as const;
  const visible = steps.filter((step) => !hidden.includes(step.id));

  return (
    <section aria-labelledby="team-setup-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="team-setup-heading" className="ui-display m-0 text-base">
          {t("Optional team setup", "可选团队设置")}
        </h2>
        <div className="flex flex-wrap gap-2">
          {hidden.length && visible.length ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                toggle.current?.focus();
                onChange([]);
              }}
            >
              {t("Show all steps", "显示全部步骤")}
            </Button>
          ) : null}
          <Button
            ref={toggle}
            size="sm"
            variant="ghost"
            aria-controls="team-setup-steps"
            aria-expanded={visible.length > 0}
            onClick={() => onChange(visible.length ? steps.map((step) => step.id) : [])}
          >
            {visible.length
              ? t("Hide checklist", "隐藏清单")
              : t("Show checklist", "显示清单")}
          </Button>
        </div>
      </div>
      <ul id="team-setup-steps" hidden={!visible.length} className="m-0 list-none divide-y divide-border p-0">
        {visible.map((step) => (
          <li key={step.id} className="flex items-start justify-between gap-3 py-3">
            <div className="min-w-0">
              {step.open ? (
                <Button
                  variant="link"
                  className="h-auto min-h-8 max-w-full px-0 py-1 text-left whitespace-normal underline"
                  disabled={disabled}
                  onClick={step.open}
                >
                  {step.title}
                </Button>
              ) : (
                <p className="m-0 py-1 text-sm font-medium">{step.title}</p>
              )}
              <p className="select-text m-0 text-xs leading-relaxed text-muted-foreground">
                {step.detail}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t(`Hide ${step.title}`, `隐藏“${step.title}”`)}
              onClick={() => {
                toggle.current?.focus();
                onChange([...hidden, step.id]);
              }}
            >
              <X aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
