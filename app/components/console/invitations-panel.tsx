// SPDX-License-Identifier: Apache-2.0
import { Copy, Eye, EyeOff } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Mark } from "~/components/scoplen/mark";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { FieldGroup, FormField } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { useLocale } from "~/lib/locale";
import type {
  TeamInvitationResource,
  TeamRole,
} from "~/lib/protocol/generated/api";
import {
  InvitationOperation,
  parseJoinLink,
  type InvitationCrypto,
  type JoinTarget,
} from "~/lib/protocol/invitation";
import { RequestFailure, type TeamApi } from "~/lib/protocol/team";
import { RoleOptions } from "./resource-editor";

export interface InvitationHandle {
  hasSecret: () => boolean;
  dispose: () => void;
}

export function InvitationPanel({
  api,
  embedded = false,
  shared,
  organization,
  ownerAllowed,
  initialTarget,
  handle,
  onChanged,
  onClose,
  onFailure,
  onBusy,
  confirm,
  disabled = false,
}: {
  api: TeamApi;
  embedded?: boolean;
  shared: InvitationCrypto;
  organization?: string;
  ownerAllowed: boolean;
  initialTarget?: JoinTarget;
  handle: RefObject<InvitationHandle | null>;
  onChanged: () => Promise<void>;
  onClose?: (unresolved: boolean) => void;
  onFailure: (failure: unknown) => void;
  onBusy: (busy: boolean) => void;
  confirm: (message: string) => Promise<boolean>;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const operation = useRef<InvitationOperation | undefined>(undefined);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [roles, setRoles] = useState<TeamRole[]>(["member"]);
  const [visible, setVisible] = useState(false);
  const [preview, setPreview] = useState<TeamInvitationResource | undefined>(
    undefined,
  );
  const [notice, setNotice] = useState("");
  const mounted = useRef(true);
  const running = useRef(false);
  const heading = useRef<HTMLSpanElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  const rolesText: Record<string, string> = {
    administrator: t("Administrator", "管理员"),
    approver: t("Approver", "审批者"),
    member: t("Member", "成员"),
    owner: t("Owner", "所有者"),
    security_auditor: t("Security auditor", "安全审计员"),
  };
  const statusesText: Record<string, string> = {
    pending: t("Pending", "待接受"),
    accepted: t("Accepted", "已接受"),
    revoked: t("Revoked", "已撤销"),
    expired: t("Expired", "已过期"),
    locked: t("Locked", "已锁定"),
  };

  useEffect(() => {
    mounted.current = true;
    handle.current = {
      hasSecret: () => Boolean(operation.current?.hasSecret),
      dispose: () => {
        operation.current?.dispose();
        operation.current = undefined;
      },
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (operation.current?.hasSecret) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      mounted.current = false;
      operation.current?.dispose();
      handle.current = null;
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [handle]);

  const pending = operation.current;

  useLayoutEffect(() => {
    if (!version || busy) return;
    if (notice) noticeRef.current?.focus();
    else if (preview && password.current && !password.current.disabled)
      password.current.focus();
    else heading.current?.focus();
  }, [version]);

  async function act(run: () => Promise<void>) {
    if (running.current || disabled) return;
    running.current = true;
    setBusy(true);
    onBusy(true);
    onFailure(undefined);
    setNotice("");
    try {
      await run();
    } catch (error) {
      if (mounted.current) onFailure(error);
    } finally {
      running.current = false;
      if (mounted.current) {
        setBusy(false);
        onBusy(false);
        setVersion((value) => value + 1);
      }
    }
  }

  async function submitOriginal() {
    const current = operation.current;
    if (!current) return;
    await current.submit(api);
    if (
      !mounted.current ||
      current !== operation.current ||
      current.state !== "confirmed"
    )
      return;
    setNotice(
      current.issued && !current.canReveal
        ? t(
            `Invitation creation confirmed. Current status is ${statusesText[current.issued.data.status]}. No password is available.`,
            `邀请创建已确认。当前状态为“${statusesText[current.issued.data.status]}”，不再显示密码。`,
          )
        : current.kind === "create"
          ? t(
              "Invitation created. Share its link and separate password with the named recipient.",
              "邀请已创建。请将链接及单独的邀请密码分享给指定接收者。",
            )
          : t(
              "Acceptance confirmed. Check the team list for your current membership.",
              "已确认接受邀请。请在团队列表中查看当前成员资格。",
            ),
    );
    await onChanged();
  }

  async function dismiss() {
    if (
      !(await confirm(
        t(
          "Dismiss this invitation operation? Its separate password and original confirmation payload will be removed from this tab. An unresolved outcome stays unresolved. Review current invitations or teams before taking a new action.",
          "要丢弃此邀请操作吗？本标签页中的单独密码及原确认请求将被清除。未确认的结果仍未确认。进行新操作前，请检查当前邀请或团队。",
        ),
      ))
    )
      return;
    const unresolved = operation.current?.state === "uncertain";
    operation.current?.dispose();
    operation.current = undefined;
    setPreview(undefined);
    setVisible(false);
    onFailure(undefined);
    setVersion((value) => value + 1);
    setNotice("");
    onClose?.(unresolved);
  }

  return (
    <Card className="scoplen-rise" data-operation-version={version}>
      <CardHeader>
        <CardTitle as="h2">
          <span ref={heading} tabIndex={-1}>
            {pending
              ? pending.kind === "create"
                ? t("Captured invitation", "已保留的邀请")
                : t("Captured acceptance", "已保留的接受操作")
              : organization
                ? t("Invite by username", "通过用户名邀请")
                : t("Join a team", "加入团队")}
          </span>
        </CardTitle>
        <Mark
          size="1.5rem"
          mood={visible ? "awake" : "closed"}
          className="text-primary"
        />
      </CardHeader>
      <CardContent>
        <fieldset disabled={disabled} className="m-0 min-w-0 border-0 p-0 wrap-anywhere">
          <FieldGroup>
            {pending ? (
              <>
                <p className="select-text m-0 font-mono text-xs text-muted-foreground">
                  {pending.invitation}
                </p>
                {pending.kind === "create" ? (
                  <p className="m-0 text-sm">
                    {t("Recipient", "接收者")} <bdi>{pending.recipient}</bdi>
                  </p>
                ) : null}
                <Alert
                  className="text-foreground"
                  variant={
                    pending.state === "uncertain" ? "destructive" : "info"
                  }
                >
                  <AlertDescription className="select-text">
                    {pending.state === "confirmed"
                      ? t(
                          "The server confirmed this operation.",
                          "服务器已确认此操作。",
                        )
                      : pending.state === "uncertain"
                        ? t(
                            "The original outcome is still unknown. This tab keeps the original request for explicit confirmation. A later refusal cannot confirm whether the first request succeeded.",
                            "原操作结果仍未确认。此标签页保留了原请求供你明确确认。后续请求被拒绝也无法判断首次请求是否成功。",
                          )
                        : t(
                            "This tab keeps the original request. Confirm it to use the same invitation ID and operation key.",
                            "此标签页保留了原请求。确认时会使用相同的邀请 ID 和操作键。",
                          )}
                  </AlertDescription>
                </Alert>

                {pending.canReveal ? (
                  <div className="flex flex-col gap-3 rounded-lg border-(length:--scoplen-border-width) border-border bg-inset/35 p-4">
                    <FormField
                      label={t("Invitation link", "邀请链接")}
                      hint={embedded ? t("Ask the recipient to paste this link under Join in the hosting service.", "请让接收者在托管服务的“加入”中粘贴链接。") : undefined}
                    >
                      <Input
                        readOnly
                        className="font-mono text-xs"
                        value={pending.link}
                        onFocus={(event) => event.target.select()}
                      />
                    </FormField>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="h-auto min-h-8 max-w-full whitespace-normal"
                        disabled={busy}
                        onClick={() => setVisible((value) => !value)}
                      >
                        {visible ? (
                          <EyeOff aria-hidden="true" className="size-3.5" />
                        ) : (
                          <Eye aria-hidden="true" className="size-3.5" />
                        )}
                        {visible
                          ? t("Hide password", "隐藏密码")
                          : t("Show separate password", "显示单独的邀请密码")}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy || !navigator.clipboard}
                        onClick={() =>
                          void act(async () => {
                            await navigator.clipboard.writeText(
                              pending.revealPassword(),
                            );
                            setNotice(
                              t(
                                "Invitation password copied. Share it separately from the link.",
                                "邀请密码已复制。请与链接分开分享。",
                              ),
                            );
                          })
                        }
                      >
                        <Copy aria-hidden="true" className="size-3.5" />
                        {t("Copy password", "复制密码")}
                      </Button>
                    </div>
                    {visible ? (
                      <output
                        aria-label={t(
                          "Separate invitation password",
                          "单独的邀请密码",
                        )}
                        className="select-text rounded-md border border-border bg-background px-3 py-2 font-mono text-base font-medium tracking-widest text-foreground"
                      >
                        {pending.revealPassword()}
                      </output>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  {pending.state !== "confirmed" ? (
                    <Button
                      variant="primary"
                      busy={busy}
                      className="h-auto min-h-9 max-w-full whitespace-normal"
                      disabled={!pending.canRetry}
                      onClick={() => void act(submitOriginal)}
                    >
                      {busy
                        ? t("Confirming…", "正在确认…")
                        : t("Confirm original operation", "确认原操作")}
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    className="h-auto min-h-9 max-w-full whitespace-normal"
                    disabled={busy}
                    onClick={() => void dismiss()}
                  >
                    {t("Dismiss and clear this operation", "丢弃并清除此操作")}
                  </Button>
                </div>

                {!busy && !pending.canRetry && pending.state !== "confirmed" ? (
                  <Alert variant="destructive" className="text-foreground">
                    <AlertDescription>
                      {t(
                        "The original receipt window ended. Review current invitations or memberships. Their current state cannot confirm the lost operation.",
                        "原回执确认期限已结束。请检查当前邀请或成员资格；当前状态不能确认丢失的原操作结果。",
                      )}
                    </AlertDescription>
                  </Alert>
                ) : null}
              </>
            ) : organization ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  const recipient = String(data.get("recipient"));
                  void act(async () => {
                    if (roles.length === 0) throw new Error("role_required");
                    operation.current = await InvitationOperation.create(
                      api,
                      shared,
                      organization,
                      recipient,
                      roles,
                    );
                    if (!mounted.current) {
                      operation.current.dispose();
                      return;
                    }
                    setVersion((value) => value + 1);
                    await submitOriginal();
                  });
                }}
              >
                <FieldGroup>
                  <FormField
                    label={t("Recipient username", "接收者用户名")}
                    hint={t(
                      "The recipient must already have an Account on this deployment. Only that Account can use this invitation.",
                      "接收者必须已有此部署上的账号。只有该账号可以使用此邀请。",
                    )}
                  >
                    <Input
                      name="recipient"
                      required
                      pattern="[a-z0-9][a-z0-9._\-]{2,63}"
                      autoCapitalize="none"
                      spellCheck={false}
                      disabled={busy}
                    />
                  </FormField>
                  <RoleOptions
                    roles={roles}
                    onChange={setRoles}
                    ownerAllowed={ownerAllowed}
                    disabled={busy}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="submit"
                      variant="primary"
                      busy={busy}
                      className="h-auto min-h-9 max-w-full whitespace-normal"
                      disabled={roles.length === 0}
                    >
                      {busy
                        ? t("Creating invitation…", "正在创建邀请…")
                        : t(
                            "Create addressed invitation",
                            "创建指定接收者的邀请",
                          )}
                    </Button>
                    {onClose ? (
                      <Button disabled={busy} onClick={() => onClose(false)}>
                        {t("Cancel", "取消")}
                      </Button>
                    ) : null}
                  </div>
                </FieldGroup>
              </form>
            ) : (
              <div className="flex flex-col gap-5">
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const source = String(
                      new FormData(event.currentTarget).get("link"),
                    );
                    void act(async () => {
                      setPreview(undefined);
                      let next: JoinTarget;
                      try {
                        next = parseJoinLink(source, api.transport.origin);
                      } catch {
                        throw new RequestFailure("invalid_invitation_link");
                      }
                      const result = await api.invitation(
                        next.organization,
                        next.invitation,
                      );
                      if (!mounted.current) return;
                      if (result.data.recipient_account_id !== api.accountId)
                        throw new RequestFailure("organization.not_found", 404);
                      setPreview(result);
                    });
                  }}
                >
                  <FieldGroup>
                    <FormField label={t("Team invitation link", "团队邀请链接")}>
                      <Input
                        name="link"
                        type="url"
                        onChange={() => setPreview(undefined)}
                        className="font-mono text-xs"
                        required
                        defaultValue={
                          initialTarget
                            ? `${api.transport.origin}/join-team#organization=${initialTarget.organization}&invitation=${initialTarget.invitation}`
                            : ""
                        }
                        disabled={busy}
                      />
                    </FormField>
                    <div>
                      <Button
                        type="submit"
                        variant="secondary"
                        disabled={busy}
                      >
                        {t("Review invitation", "查看邀请")}
                      </Button>
                    </div>
                  </FieldGroup>
                </form>

                {preview ? (
                  <form
                    className="rounded-lg border-(length:--scoplen-border-width) border-border bg-inset/35 p-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const input = event.currentTarget.elements.namedItem(
                        "password",
                      ) as HTMLInputElement;
                      const entered = input.value;
                      input.value = "";
                      void act(async () => {
                        operation.current = await InvitationOperation.accept(
                          api,
                          shared,
                          { organization: preview.data.organization_id, invitation: preview.id },
                          entered,
                        );
                        if (!mounted.current) {
                          operation.current.dispose();
                          return;
                        }
                        setVersion((value) => value + 1);
                        await submitOriginal();
                      });
                    }}
                  >
                    <FieldGroup>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="ui-display m-0 text-base">
                          {preview.data.organization_name}
                        </h3>
                        <Badge variant="outline">
                          {statusesText[preview.data.status]}
                        </Badge>
                      </div>
                      <p className="m-0 text-sm text-muted-foreground">
                        {t("Recipient", "接收者")}{" "}
                        <strong className="text-foreground">
                          {preview.data.recipient_username}
                        </strong>{" "}
                        ·{" "}
                        {preview.data.roles
                          .map((role) => rolesText[role] ?? role)
                          .join(", ")}
                      </p>
                      <FormField
                        label={t("Separate invitation password", "单独的邀请密码")}
                      >
                        <Input
                          name="password"
                          ref={password}
                          type="password"
                          autoComplete="off"
                          maxLength={8}
                          minLength={8}
                          pattern="[0-9A-HJKMNP-TV-Z]{8}"
                          required
                          disabled={busy || preview.data.status !== "pending"}
                        />
                      </FormField>
                      <div>
                        <Button
                          type="submit"
                          variant="primary"
                          className="h-auto min-h-9 max-w-full whitespace-normal"
                          disabled={busy || preview.data.status !== "pending"}
                        >
                          {t("Accept this team invitation", "接受此团队邀请")}
                        </Button>
                      </div>
                    </FieldGroup>
                  </form>
                ) : null}

                <p className="select-text m-0 text-xs text-muted-foreground">
                  {t(
                    "An inaccessible invitation may belong to another Account. Sign in with the intended Account and review it again. Joining never changes your Personal keys or other teams.",
                    "无法查看的邀请可能发给了其他账号。请使用预期账号登录后重新查看。加入团队不会更改个人密钥或其他团队。",
                  )}
                </p>
              </div>
            )}

            {notice ? (
              <Alert variant="info" role="status">
                <AlertDescription className="select-text">
                  <div ref={noticeRef} tabIndex={-1}>{notice}</div>
                </AlertDescription>
              </Alert>
            ) : null}

            <p className="select-text m-0 text-xs leading-relaxed text-muted-foreground">
              {t(
                "The separate invitation password exists only in this tab. Dismissal, Lock, reload or closing the tab clears it. The server cannot recover it. To replace a lost password, review and explicitly revoke the selected pending invitation before creating a new one.",
                "单独的邀请密码仅保留在此标签页中。丢弃、锁定、刷新或关闭标签页都会清除它，服务器无法恢复。密码丢失后，请查看并明确撤销所选的待接受邀请，再创建新邀请。",
              )}
            </p>
          </FieldGroup>
        </fieldset>
      </CardContent>
    </Card>
  );
}
