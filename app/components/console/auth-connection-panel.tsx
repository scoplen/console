// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef, useState, type RefObject } from "react";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { FieldGroup, FormField } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { useLocale } from "~/lib/locale";
import { AuthConnectionActions } from "~/lib/protocol/auth-connection";
import { requestFeedback } from "~/lib/protocol/feedback";
import type { AuthConnectionDraftResource } from "~/lib/protocol/generated/api";
import { RequestFailure, type TeamApi } from "~/lib/protocol/team";
import { AuthGovernancePanel } from "./auth-governance-panel";
import { ConnectionTarget } from "./member-link-panel";
import { ProviderSignInLink } from "./provider-sign-in-link";

export interface AuthConnectionHandle {
  hasLocalWork(): boolean;
}

type Action =
  | "governance-read"
  | "governance-enable"
  | "governance-disable"
  | "read"
  | "start"
  | "status"
  | "abandon"
  | "confirm"
  | "suspend"
  | "recover"
  | "discard";

export function AuthConnectionPanel({
  api,
  organization,
  draft,
  disabled,
  handle,
  onBusy,
}: {
  api: TeamApi;
  organization: string;
  draft?: AuthConnectionDraftResource;
  disabled: boolean;
  handle: RefObject<AuthConnectionHandle | null>;
  onBusy: (busy: boolean) => void;
}) {
  const { t } = useLocale();
  const controller = useRef<AuthConnectionActions | null>(null);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ error: unknown; action: Action }>();
  const [suspension, setSuspension] = useState<string>();
  const [discarding, setDiscarding] = useState(false);
  const [, refresh] = useState(0);

  const actions = controller.current;
  const current = actions?.current;
  const candidate = actions?.candidate;
  const pending = actions?.hasPendingReceipt;
  const waiting = (actions?.waitRemaining ?? 0) > 0;
  const blocked = busy || disabled;
  const awaitingRecovery =
    pending &&
    failure?.error instanceof RequestFailure &&
    failure.error.changed &&
    failure.action !== "recover";

  useEffect(() => {
    const workflow = new AuthConnectionActions(api, organization);
    controller.current = workflow;
    handle.current = { hasLocalWork: () => workflow.hasLocalWork };
    refresh((value) => value + 1);
    return () => {
      workflow.dispose();
      controller.current = null;
      handle.current = null;
      running.current = false;
      onBusy(false);
    };
  }, [api, organization, handle, onBusy]);

  useEffect(() => {
    const remaining = Math.max(
      actions?.candidateRemaining ?? 0,
      actions?.waitRemaining ?? 0,
    );
    if (!remaining) return;
    const timer = window.setTimeout(
      () => refresh((value) => value + 1),
      Math.ceil(remaining),
    );
    return () => window.clearTimeout(timer);
  }, [actions, candidate, waiting]);

  async function run(
    action: Action,
    execute: (workflow: AuthConnectionActions) => void | Promise<void>,
  ) {
    const workflow = controller.current;
    if (!workflow || disabled || running.current) return;
    running.current = true;
    setBusy(true);
    onBusy(true);
    setFailure(undefined);
    setSuspension(undefined);
    setDiscarding(false);
    try {
      await execute(workflow);
    } catch (error) {
      if (controller.current === workflow) setFailure({ error, action });
    } finally {
      if (controller.current === workflow) {
        running.current = false;
        setBusy(false);
        onBusy(false);
      }
    }
  }

  function failureMessage({
    action,
    error,
  }: {
    action: Action;
    error: unknown;
  }) {
    if (error instanceof RequestFailure) {
      if (error.code === "invalid_governance_key")
        return t(
          "Enter the dedicated EvenRel application API key for this Space.",
          "请输入此 Space 的 EvenRel 专用应用 API 密钥。",
        );
      if (action.startsWith("governance-")) {
        if (error.code === "policy.denied")
          return t(
            "Check your Owner access. Changes require a Scoplen password sign-in within five minutes and enabling requires a key restricted to this Space.",
            "请确认你仍是团队所有者。更改前须在五分钟内使用 Scoplen 密码登录，启用时需使用仅限此 Space 的密钥。",
          );
        if (error.changed || error.status === 412 || error.code === "governance_review_required")
          return t(
            "Read governance status again and review the current connection before making another change.",
            "请重新查看治理状态，核对当前连接后再进行更改。",
          );
      }
      if (error.code === "invalid_connection_candidate")
        return t(
          "Check the Space ID. The client ID and secret must each fit in 512 UTF-8 bytes and contain no control characters.",
          "请核对 Space ID。客户端 ID 和密钥各自不得超过 512 个 UTF-8 字节，也不能含控制字符。",
        );
      if (
        error.code === "policy.denied" &&
        (action === "start" || action === "confirm")
      )
        return t(
          "You need current Owner permission and a Scoplen password sign-in within five minutes. Sign in again and start a new verification if this session is too old.",
          "需要当前所有者权限，并且须在五分钟内使用 Scoplen 密码登录。如果会话过旧，请重新登录并开始验证。",
        );
      if (error.code === "connection_review_required")
        return t(
          "Review the current connection and draft before continuing.",
          "继续之前请核对当前连接和草案。",
        );
    }
    return requestFeedback(error, t);
  }

  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-border bg-inset/25 p-4"
      aria-labelledby="auth-connection-heading"
      aria-busy={busy}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="auth-connection-heading" className="ui-display m-0 text-base">
          {t("Organization connection", "组织连接")}
        </h3>
        {current ? (
          <Badge
            variant={
              current.data.status === "active" ? "primary" : "destructive"
            }
          >
            {current.data.status === "active"
              ? t("Active connection", "连接已激活")
              : t("Suspended connection", "连接已暂停")}
          </Badge>
        ) : null}
      </div>

      {current ? (
        <ConnectionTarget data={current.data} />
      ) : !pending && !actions?.receipt ? (
        <p className="m-0 text-xs text-muted-foreground">
          {current === null
            ? t(
                "No connection is visible for this team.",
                "此团队没有可见的连接。",
              )
            : t(
                "Read the connection status before making changes.",
                "更改前请查看连接状态。",
              )}
        </p>
      ) : null}

      {failure && !waiting && !awaitingRecovery ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription className="select-text">
            {failureMessage(failure)}
          </AlertDescription>
        </Alert>
      ) : null}

      {waiting ? (
        <Alert variant="info" role="status">
          <AlertDescription>
            {t(
              "A verification may still be active in this browser session. Wait up to five minutes before starting again.",
              "此浏览器会话可能仍在验证中。请等待最多五分钟后再开始。",
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      {actions?.receipt ? (
        <Alert variant="info" role="status">
          <AlertDescription>
            <p className="m-0">
              {actions.receipt.data.status === "active"
                ? t(
                    "The original activation is confirmed.",
                    "原激活操作已确认。",
                  )
                : t(
                    "The original suspension is confirmed.",
                    "原暂停操作已确认。",
                  )}
            </p>
            <p className="mt-1 mb-0">
              {t(
                "Read the connection to see its current status.",
                "查看连接可获取当前状态。",
              )}
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={blocked}
          onClick={() => void run("read", (workflow) => workflow.readCurrent())}
        >
          {t("Read connection status", "查看连接状态")}
        </Button>
        {current?.data.status === "active" && !pending && !suspension ? (
          <Button
            variant="destructive"
            size="sm"
            disabled={blocked}
            onClick={() => setSuspension(current.id)}
          >
            {t("Review suspension", "查看暂停操作")}
          </Button>
        ) : null}
      </div>

      {suspension && current?.id === suspension ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-col gap-3">
            <p className="m-0">
              {t(
                "This pauses sign-in through this connection. Actions that require it, including governed certificate issuance and receipt recovery, stay blocked. Suspension leaves native memberships and issued certificates unchanged. To remove a member, open Members.",
                "这会暂停通过此连接登录。依赖此连接的操作仍会受限，包括受治理的证书签发和回执恢复。暂停连接不影响本地成员资格和已签发的证书。如需移除成员，请打开“成员”。",
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={blocked}
                onClick={() => setSuspension(undefined)}
              >
                {t("Keep connection", "保留连接")}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={blocked}
                onClick={() =>
                  void run("suspend", (workflow) =>
                    workflow.suspend(suspension),
                  )
                }
              >
                {t("Suspend connection", "暂停连接")}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {pending ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-col gap-3">
            <p className="m-0">
              {t(
                "The result is unconfirmed. You can recover the original result from this session while it is eligible.",
                "操作结果尚未确认。当前会话仍符合条件时，可恢复原操作的结果。",
              )}
            </p>
            {discarding ? (
              <p className="m-0">
                {t(
                  "Clearing recovery information will leave only the current connection status available.",
                  "清除恢复信息后，只能查看当前连接状态。",
                )}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                disabled={blocked || !actions?.canRecover || discarding}
                onClick={() =>
                  void run("recover", (workflow) => workflow.recover())
                }
              >
                {t("Recover original result", "恢复原操作结果")}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={blocked}
                onClick={() =>
                  discarding
                    ? void run("discard", (workflow) =>
                        workflow.discardReceipt(),
                      )
                    : setDiscarding(true)
                }
              >
                {discarding
                  ? t("Clear recovery information", "清除恢复信息")
                  : t("Review clearing recovery", "查看清除恢复信息的影响")}
              </Button>
              {discarding ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={blocked}
                  onClick={() => setDiscarding(false)}
                >
                  {t("Keep recovery information", "保留恢复信息")}
                </Button>
              ) : null}
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {candidate && !pending ? (
        <div
          className="flex flex-col gap-3 rounded-md border border-border bg-raised p-4"
          aria-label={t("Candidate connection", "候选连接")}
        >
          <ConnectionTarget data={candidate.attempt} />
          <p className="m-0 text-sm" role="status">
            {candidate.attempt.status === "verified"
              ? t(
                  "Sign-in verified. Review these settings before installing the connection.",
                  "登录已验证。请在启用连接前核对这些设置。",
                )
              : candidate.attempt.status === "failed"
                ? t(
                    "Verification failed. Abandon this candidate before starting again.",
                    "验证失败。请先放弃此候选连接，再重新开始。",
                  )
                : t(
                    "Complete sign-in in the new tab, then return here to check verification.",
                    "请在新标签页完成登录，然后返回此处查看验证结果。",
                  )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {candidate.url && !blocked ? (
              <ProviderSignInLink href={candidate.url}>
                {t("Open Auth sign-in in a new tab", "在新标签页打开 Auth 登录")}
              </ProviderSignInLink>
            ) : null}
            {candidate.attempt.status === "pending" ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={blocked}
                onClick={() =>
                  void run("status", (workflow) => workflow.checkCandidate())
                }
              >
                {t("Check verification", "查看验证结果")}
              </Button>
            ) : null}
            {draft &&
            candidate.attempt.status === "verified" &&
            draft.id === candidate.attempt.draft_generation &&
            current !== undefined &&
            (current?.id ?? null) === candidate.attempt.expected_revision ? (
              <Button
                variant="primary"
                size="sm"
                disabled={blocked}
                onClick={() =>
                  void run("confirm", (workflow) => workflow.confirm(draft.id))
                }
              >
                {current?.data.status === "active"
                  ? t("Replace connection", "替换连接")
                  : t("Activate connection", "激活连接")}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              disabled={blocked}
              onClick={() =>
                void run("abandon", (workflow) => workflow.abandon())
              }
            >
              {t("Abandon candidate", "放弃候选连接")}
            </Button>
          </div>
        </div>
      ) : null}

      <AuthGovernancePanel
        key={`${current?.id}:${actions?.governance?.revision}:${api.transport.sessionGeneration}`}
        connection={current}
        setting={actions?.governance}
        disabled={blocked || Boolean(candidate || pending || waiting || suspension)}
        onRead={() =>
          void run("governance-read", async (workflow) => {
            await workflow.readCurrent();
            await workflow.readGovernance();
          })
        }
        onEnable={(revision, key) =>
          void run("governance-enable", (workflow) =>
            workflow.enableGovernance(revision, key),
          )
        }
        onDisable={(revision) =>
          void run("governance-disable", (workflow) =>
            workflow.disableGovernance(revision),
          )
        }
      />

      {draft &&
      current !== undefined &&
      !candidate &&
      !pending &&
      !waiting &&
      !suspension ? (
        <form
          key={`${draft.id}:${current?.id ?? "none"}`}
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            if (blocked) return;
            const data = new FormData(event.currentTarget);
            event.currentTarget.reset();
            void run("start", (workflow) =>
              workflow.start(draft, {
                client_id: String(data.get("client_id")),
                client_secret: String(data.get("client_secret")),
                space_id: String(data.get("space_id")),
              }),
            );
            data.delete("client_secret");
          }}
        >
          <FieldGroup>
            <FormField label={t("Candidate issuer", "候选签发方")}>
              <output
                className="select-text rounded-md border border-border bg-background px-3 py-2 font-mono text-xs wrap-anywhere text-foreground"
                dir="ltr"
              >
                {draft.data.issuer}
              </output>
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t("Client ID", "客户端 ID")}>
                <Input
                  name="client_id"
                  dir="ltr"
                  className="font-mono text-xs"
                  required
                  maxLength={512}
                  disabled={blocked}
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </FormField>
              <FormField label={t("Client secret", "客户端密钥")}>
                <Input
                  name="client_secret"
                  type="password"
                  dir="ltr"
                  autoComplete="off"
                  required
                  maxLength={512}
                  disabled={blocked}
                />
              </FormField>
            </div>
            <FormField
              label="Auth Space ID"
              hint={t(
                "Enter the exact ID from EvenRel. It starts with spc_ and is case-sensitive.",
                "请输入 EvenRel 提供的完整 ID，以 spc_ 开头，区分大小写。",
              )}
            >
              <Input
                name="space_id"
                dir="ltr"
                className="font-mono text-xs"
                required
                maxLength={96}
                pattern="spc_[A-Za-z0-9_\-]{1,92}"
                disabled={blocked}
                autoCapitalize="none"
                spellCheck={false}
              />
            </FormField>
            <div>
              <Button type="submit" variant="primary" size="sm" disabled={blocked}>
                {t("Start candidate verification", "开始验证候选连接")}
              </Button>
            </div>
          </FieldGroup>
        </form>
      ) : null}
    </section>
  );
}
