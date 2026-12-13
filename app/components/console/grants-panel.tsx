// SPDX-License-Identifier: Apache-2.0
import { Plus, RefreshCw } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react";
import { ChoiceSelect } from "~/components/scoplen/choice-select";
import { useConfirmation } from "~/components/scoplen/dialog";
import { EmptyState } from "~/components/scoplen/empty-state";
import { HostEgg } from "~/components/scoplen/host-egg";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { FieldGroup, FormField } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { useLocale } from "~/lib/locale";
import { requestFeedback } from "~/lib/protocol/feedback";
import type {
  GrantFields,
  GrantResource,
  InventoryHostResource,
  TeamMemberResource,
} from "~/lib/protocol/generated/api";
import {
  GrantActions,
  GrantApi,
  grantFields,
  grantStatus,
} from "~/lib/protocol/grants";
import { RequestFailure, type TeamApi } from "~/lib/protocol/team";
import { useSshAccessNotice } from "./ssh-access-notice";

interface Draft {
  fields: GrantFields;
  original?: GrantResource;
  preview: boolean;
}

export function GrantPreview({
  fields,
  member,
  host,
}: {
  fields: GrantFields;
  member: string;
  host: string;
}) {
  const { t } = useLocale();
  return (
    <dl className="select-text m-0 grid min-w-0 grid-cols-1 gap-x-4 gap-y-2 rounded-md border border-border bg-inset/35 p-3 text-xs wrap-anywhere @sm:grid-cols-2 @3xl:grid-cols-5">
      <div>
        <dt className="text-muted-foreground">{t("Member", "成员")}</dt>
        <dd className="m-0 font-medium text-foreground">{member}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{t("Host", "主机")}</dt>
        <dd className="m-0 font-medium text-foreground">{host}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">
          {t("Remote user", "远程用户名")}
        </dt>
        <dd className="m-0 font-mono whitespace-break-spaces text-foreground">
          <bdi>{fields.remote_user}</bdi>
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">
          {t("Starts (UTC)", "开始时间（UTC）")}
        </dt>
        <dd className="m-0 font-mono text-foreground">
          <time dateTime={fields.valid_from}>{fields.valid_from}</time>
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">
          {t("Ends (UTC)", "结束时间（UTC）")}
        </dt>
        <dd className="m-0 font-mono text-foreground">
          {fields.valid_until === null ? (
            t("No expiry", "无到期时间")
          ) : (
            <time dateTime={fields.valid_until}>{fields.valid_until}</time>
          )}
        </dd>
      </div>
    </dl>
  );
}

export function GrantPanel({
  teamApi,
  organization,
  disabled,
  handle,
  onBusy,
}: {
  teamApi: TeamApi;
  organization: string;
  disabled: boolean;
  handle: RefObject<{ hasLocalWork(): boolean } | null>;
  onBusy: (busy: boolean) => void;
}) {
  const { t } = useLocale();
  const { confirm, dialog } = useConfirmation();
  const sshAccess = useSshAccessNotice();
  const workflow = useRef<GrantActions | null>(null);
  const generation = useRef(0);
  const running = useRef(false);
  const editor = useRef<HTMLHeadingElement>(null);
  const review = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const [items, setItems] = useState<GrantResource[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [members, setMembers] = useState<TeamMemberResource[]>([]);
  const [hosts, setHosts] = useState<InventoryHostResource[]>([]);
  const [memberNext, setMemberNext] = useState<string | null>(null);
  const [hostNext, setHostNext] = useState<string | null>(null);
  const [choiceFailure, setChoiceFailure] = useState(false);
  const [busy, setBusy] = useState(true);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<Draft | undefined>();
  const [failure, setFailure] = useState<unknown>();
  const [notice, setNotice] = useState("");
  const [, renderPending] = useState(0);
  const [now, setNow] = useState(Date.now());
  const blocked = disabled || busy;
  const pending = workflow.current?.pending;
  const reviewRequired = workflow.current?.reviewRequired ?? false;
  const editing = Boolean(draft && !pending && !reviewRequired);
  const editable = ready && !blocked && !pending && !reviewRequired && !editing;

  useImperativeHandle(handle, () => ({
    hasLocalWork: () => editing || Boolean(workflow.current?.pending),
  }), [editing]);

  useEffect(() => {
    if (blocked || !returnFocus.current) return;
    returnFocus.current = false;
    if (failure !== undefined || notice || reviewRequired) feedback.current?.focus();
    else if (draft?.preview) review.current?.focus();
    else if (draft) editor.current?.focus();
    else opener.current?.focus();
  });

  const memberName = (id: string) =>
    members.find((item) => item.id === id)?.data.username ?? id;
  const hostName = (id: string) =>
    hosts.find((item) => item.id === id)?.data.fields.name ?? id;

  const statusInfo = (item: GrantResource) => {
    const s = grantStatus(item.data, now);
    return {
      code: s,
      label: {
        active: t("Active", "有效"),
        future: t("Scheduled", "未开始"),
        expired: t("Expired", "已过期"),
      }[s],
    };
  };

  async function read(actions: GrantActions, epoch: number, cursor?: string) {
    actions.assertCurrent();
    const page = await actions.api.list(cursor);
    if (generation.current !== epoch) return;
    actions.assertCurrent();
    setReady(true);
    setItems((current) => (cursor ? [...current, ...page.items] : page.items));
    setNext(page.next_cursor);
  }

  useEffect(() => {
    const actions = new GrantActions(
      new GrantApi(teamApi.transport, organization),
    );
    workflow.current = actions;
    const epoch = ++generation.current;
    running.current = true;
    setBusy(true);
    onBusy(true);
    setReady(false);
    returnFocus.current = false;
    setItems([]);
    setNext(null);
    setMembers([]);
    setHosts([]);
    setMemberNext(null);
    setHostNext(null);
    setDraft(undefined);
    setFailure(undefined);
    setNotice("");
    void read(actions, epoch)
      .then(() => (generation.current === epoch ? choices(epoch) : undefined))
      .catch((error: unknown) => {
        if (generation.current === epoch) {
          setReady(false);
          setItems([]);
          setNext(null);
          setFailure(error);
        }
      })
      .finally(() => {
        if (generation.current === epoch) {
          running.current = false;
          setBusy(false);
          onBusy(false);
        }
      });
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      ++generation.current;
      actions.dispose();
      running.current = false;
      onBusy(false);
      window.clearInterval(timer);
    };
  }, [teamApi, organization, onBusy]);

  async function run(
    action: (actions: GrantActions, epoch: number) => Promise<void>,
  ) {
    const actions = workflow.current;
    const epoch = generation.current;
    if (!actions || running.current || disabled) return;
    running.current = true;
    setBusy(true);
    onBusy(true);
    setFailure(undefined);
    setNotice("");
    try {
      actions.assertCurrent();
      await action(actions, epoch);
    } catch (error) {
      if (generation.current === epoch) {
        setFailure(error);
        if (actions.reviewRequired) setDraft(undefined);
        if (
          error instanceof RequestFailure &&
          (error.code === "session_changed" || [401, 403, 404].includes(error.status))
        ) {
          setReady(false);
          setItems([]);
          setNext(null);
          setMembers([]);
          setHosts([]);
          setDraft(undefined);
        }
      }
    } finally {
      if (generation.current === epoch) {
        running.current = false;
        returnFocus.current = true;
        setBusy(false);
        onBusy(false);
        renderPending((value) => value + 1);
      }
    }
  }

  async function choices(epoch: number, append = false) {
    const results = await Promise.allSettled([
      append && !memberNext
        ? Promise.resolve(undefined)
        : teamApi.members(
            organization,
            append ? (memberNext ?? undefined) : undefined,
          ),
      append && !hostNext
        ? Promise.resolve(undefined)
        : teamApi.list(
            organization,
            "hosts",
            append ? (hostNext ?? undefined) : undefined,
          ),
    ]);
    if (generation.current !== epoch) return;
    workflow.current?.assertCurrent();
    const [memberResult, hostResult] = results;
    setChoiceFailure(results.some((result) => result.status === "rejected"));
    if (memberResult.status === "fulfilled") {
      const page = memberResult.value;
      if (page) {
        setMembers((current) =>
          append && memberNext ? [...current, ...page.items] : page.items,
        );
        setMemberNext(page.next_cursor);
      }
    } else {
      setMembers([]);
      setMemberNext(null);
    }
    if (hostResult.status === "fulfilled") {
      const page = hostResult.value;
      if (page) {
        setHosts((current) =>
          append && hostNext ? [...current, ...page.items] : page.items,
        );
        setHostNext(page.next_cursor);
      }
    } else {
      setHosts([]);
      setHostNext(null);
    }
  }

  async function open(
    actions: GrantActions,
    epoch: number,
    original?: GrantResource,
  ) {
    const current = original ? await actions.api.get(original.id) : undefined;
    if (generation.current !== epoch) return;
    actions.assertCurrent();
    await choices(epoch);
    if (generation.current !== epoch) return;
    const fields = current
      ? grantFields(current.data)
      : {
          membership: "",
          host: "",
          remote_user: "",
          valid_from: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
          valid_until: new Date(Date.now() + 3_600_000)
            .toISOString()
            .replace(/\.\d+Z$/, "Z"),
        };
    setDraft({ fields, original: current, preview: false });
  }

  function update(patch: Partial<GrantFields>) {
    setDraft((current) =>
      current
        ? {
            ...current,
            preview: false,
            fields: { ...current.fields, ...patch },
          }
        : current,
    );
  }

  function preview() {
    if (!draft || blocked || draft.preview) return;
    returnFocus.current = true;
    try {
      const fields = grantFields(draft.fields);
      if (
        !members.some(
          (item) =>
            item.id === fields.membership && item.data.status === "active",
        ) ||
        !hosts.some((item) => item.id === fields.host)
      )
        throw new Error("Unavailable Grant reference.");
      setFailure(undefined);
      setDraft({ ...draft, fields, preview: true });
    } catch {
      setFailure(new RequestFailure("invalid_grant_input"));
    }
  }

  async function saved(
    actions: GrantActions,
    epoch: number,
    confirmation = false,
  ) {
    if (confirmation) await actions.confirm();
    else if (draft?.original)
      await actions.replace(draft.original, draft.fields);
    else if (draft) await actions.create(draft.fields);
    if (generation.current !== epoch) return;
    setDraft(undefined);
    setReady(false);
    setItems([]);
    setNext(null);
    setNotice(
      confirmation
        ? t("Original creation confirmed.", "已确认原创建操作。")
        : t("Grant saved.", "授权已保存。"),
    );
    await read(actions, epoch);
  }

  return (
    <section
      className="@container flex min-w-0 flex-col gap-4"
      aria-label={t("Host Grants", "主机连接授权")}
      aria-busy={busy}
    >
      {dialog}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="select-text m-0 max-w-2xl text-sm text-muted-foreground">
          {t(
            "Give a member permission to connect to one Host as a specific remote user. Manage Host visibility separately. Withdrawing a Grant stops new certificates under that Grant. Issued certificates keep their expiry and existing direct connections stay open.",
            "允许成员以指定远程用户名连接一台主机。主机可见权限单独管理。撤回授权后，团队不再依据该授权签发新证书。已签发的证书到期时间不变，现有直连不会断开。",
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={blocked || editing}
            onClick={() =>
              void run(async (actions, epoch) => {
                await read(actions, epoch);
                if (generation.current === epoch) {
                  actions.reviewed();
                  setDraft(undefined);
                  setNotice(
                    t(
                      "Current Grants loaded. Review a Grant before editing.",
                      "已加载当前授权。请查看授权后再编辑。",
                    ),
                  );
                }
              })
            }
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            {busy && !draft
              ? t("Loading…", "加载中…")
              : t("Refresh Grants", "刷新授权")}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!editable}
            onClick={(event) => {
              opener.current = event.currentTarget;
              void run(open);
            }}
          >
            <Plus aria-hidden="true" className="size-3.5" />
            {t("Create Grant", "创建授权")}
          </Button>
        </div>
      </div>

      {notice ? (
        <Alert variant="info" role="status">
          <div
            ref={failure === undefined ? feedback : undefined}
            tabIndex={-1}
            className="select-text"
          >
            {notice}
          </div>
        </Alert>
      ) : null}

      {failure !== undefined ? (
        <Alert variant="destructive" role="alert" className="text-foreground">
          <div ref={feedback} tabIndex={-1} className="select-text wrap-anywhere">
            {failure instanceof RequestFailure && failure.code === "session_changed"
              ? t(
                  "This session ended. Sign in again and review the current Grants.",
                  "会话已结束。请重新登录并查看当前授权。",
                )
              : failure instanceof RequestFailure && failure.code === "invalid_grant_input"
              ? t(
                  "Choose a current member and Host, enter a short remote username without control characters, and use UTC times such as 2030-01-01T09:00:00Z. The end must follow the start, or choose No expiry.",
                  "请选择当前成员与主机，输入不含控制字符的简短远程用户名，并按 2030-01-01T09:00:00Z 格式填写 UTC 时间。结束必须晚于开始，或选择无到期时间。",
                )
              : requestFeedback(failure, t)}
          </div>
        </Alert>
      ) : null}

      {pending ? (
        <Alert
          variant="destructive"
          className="text-foreground"
          aria-label={t("Unconfirmed creation", "待确认的创建操作")}
        >
          <h2 className="m-0 text-sm font-semibold">
            {t("Creation is unconfirmed", "创建结果尚未确认")}
          </h2>
          <AlertDescription className="flex flex-col gap-3">
            <p className="select-text m-0">
              {t(
                "Keep this tab open to confirm this exact creation. Nothing retries automatically. Leaving this view or signing out loses its confirmation data; review current Grants before creating a replacement.",
                "请保留此标签页以确认这次原创建操作。不会自动重试。离开此页面或退出会丢失确认数据；创建替代授权前，请先查看当前授权。",
              )}
            </p>
            <GrantPreview
              fields={pending.body.data}
              member={memberName(pending.body.data.membership)}
              host={hostName(pending.body.data.host)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={blocked || Date.now() >= pending.deadline}
                onClick={() =>
                  void run((actions, epoch) => saved(actions, epoch, true))
                }
              >
                {t("Confirm original creation", "确认原创建操作")}
              </Button>
              <Button
                variant="ghost"
                disabled={blocked}
                onClick={() =>
                  void (async () => {
                    const epoch = generation.current;
                    if (
                      (await confirm(
                        t(
                          "Discard the confirmation data? Creation may have completed. Refresh and review the current Grants before making a replacement.",
                          "要丢弃确认数据吗？创建可能已完成。请刷新并查看当前授权，再创建替代授权。",
                        ),
                      )) &&
                      epoch === generation.current &&
                      workflow.current?.pending === pending
                    ) {
                      workflow.current?.discard();
                      setFailure(undefined);
                      setNotice("");
                      returnFocus.current = true;
                      setDraft(undefined);
                      renderPending((value) => value + 1);
                    }
                  })()
                }
              >
                {t("Discard confirmation", "丢弃确认数据")}
              </Button>
            </div>
            {Date.now() >= pending.deadline ? (
              <p className="m-0 font-medium">
                {t(
                  "The confirmation window has expired. Review current Grants before continuing.",
                  "确认期限已过。请查看当前授权后再继续。",
                )}
              </p>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {reviewRequired ? (
        <Alert variant="info" role="status">
          <div ref={failure === undefined && !notice ? feedback : undefined} tabIndex={-1}>
            {t(
              "Refresh Grants and review the current values before another edit. Your previous edit will not be resent.",
              "请刷新授权并查看当前值后再编辑。不会重新发送之前的编辑。",
            )}
          </div>
        </Alert>
      ) : null}

      {draft && !pending && !reviewRequired ? (
        <Card className="scoplen-rise">
          <CardHeader>
            <h2 ref={editor} tabIndex={-1} className="ui-display m-0 text-base leading-snug">
              {draft.original
                ? t("Replace Grant", "替换授权")
                : t("New Grant", "新授权")}
            </h2>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                preview();
              }}
            >
              {choiceFailure ? (
                <Alert variant="info" className="mb-4">
                  <AlertDescription>
                    {t(
                      "Some choices could not be loaded with your current permissions. Only loaded current choices can be selected.",
                      "当前权限下未能加载部分选项。仅可选择已加载的当前选项。",
                    )}
                  </AlertDescription>
                </Alert>
              ) : null}
              <FieldGroup>
                <ChoiceSelect
                  label={t("Member", "成员")}
                  placeholder={t("Choose a current member", "选择当前成员")}
                  value={draft.fields.membership}
                  disabled={blocked || draft.preview}
                  onChange={(membership) => update({ membership })}
                  options={members
                    .filter((item) => item.data.status === "active")
                    .map((item) => ({
                      id: item.id,
                      label: item.data.username,
                      detail: item.id,
                    }))}
                />
                <ChoiceSelect
                  label={t("Host", "主机")}
                  placeholder={t("Choose a Host", "选择主机")}
                  value={draft.fields.host}
                  disabled={blocked || draft.preview}
                  onChange={(host) => update({ host })}
                  options={hosts.map((item) => ({
                    id: item.id,
                    label: item.data.fields.name,
                    detail: item.data.fields.address,
                  }))}
                />
                {memberNext || hostNext ? (
                  <div>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={blocked || draft.preview}
                      onClick={() =>
                        void run((_actions, epoch) => choices(epoch, true))
                      }
                    >
                      {t("Load more choices", "加载更多选项")}
                    </Button>
                  </div>
                ) : null}
                <FormField
                  label={t("Remote user", "远程用户名")}
                  hint={t(
                    "Used exactly as entered, including spaces and letter case.",
                    "按输入原样使用，包括空格和字母大小写。",
                  )}
                >
                  <Input
                    value={draft.fields.remote_user}
                    disabled={blocked || draft.preview}
                    required
                    className="font-mono"
                    onChange={(event) =>
                      update({ remote_user: event.target.value })
                    }
                    autoComplete="off"
                    spellCheck={false}
                  />
                </FormField>

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label={t("Starts (UTC)", "开始时间（UTC）")}>
                    <Input
                      value={draft.fields.valid_from}
                      disabled={blocked || draft.preview}
                      required
                      className="font-mono"
                      placeholder="2030-01-01T09:00:00Z"
                      onChange={(event) =>
                        update({ valid_from: event.target.value })
                      }
                      autoComplete="off"
                    />
                  </FormField>
                  <FormField label={t("Ends (UTC)", "结束时间（UTC）")}>
                    <Input
                      value={draft.fields.valid_until ?? ""}
                      disabled={
                        blocked ||
                        draft.preview ||
                        draft.fields.valid_until === null
                      }
                      required={draft.fields.valid_until !== null}
                      className="font-mono"
                      placeholder="2030-01-01T10:00:00Z"
                      onChange={(event) =>
                        update({ valid_until: event.target.value })
                      }
                      autoComplete="off"
                    />
                  </FormField>
                </div>

                <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={draft.fields.valid_until === null}
                    disabled={blocked || draft.preview}
                    onChange={(event) =>
                      update({ valid_until: event.target.checked ? null : "" })
                    }
                  />
                  {t("No expiry", "无到期时间")}
                </label>

                {draft.preview ? (
                  <div className="flex flex-col gap-2 pt-2">
                    <h3 ref={review} tabIndex={-1} className="ui-display m-0 text-sm">
                      {t("Review connection permission", "确认连接权限")}
                    </h3>
                    <GrantPreview
                      fields={draft.fields}
                      member={memberName(draft.fields.membership)}
                      host={hostName(draft.fields.host)}
                    />
                    {draft.original ? (
                      <p className="m-0 text-sm wrap-anywhere">
                        {t(
                          "Replacing this Grant applies the new terms to future requests. It adds no certificates to the key revocation list (KRL).",
                          "替换授权后，后续申请将使用新条件。此操作不会将已签发的证书加入密钥撤销列表（KRL）。",
                        )}{" "}
                        {sshAccess}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {draft.preview ? (
                    <>
                      <Button
                        variant="primary"
                        busy={busy}
                        disabled={blocked}
                        onClick={() => void run(saved)}
                      >
                        {busy
                          ? t("Saving…", "保存中…")
                          : draft.original
                            ? t("Replace Grant", "替换授权")
                            : t("Create Grant", "创建授权")}
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={blocked}
                        onClick={() => {
                          setFailure(undefined);
                          returnFocus.current = true;
                          setDraft({ ...draft, preview: false });
                        }}
                      >
                        {t("Back to edit", "返回编辑")}
                      </Button>
                    </>
                  ) : (
                    <Button type="submit" variant="primary" disabled={blocked}>
                      {t("Review Grant", "预览授权")}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    disabled={blocked}
                    onClick={() => {
                      setFailure(undefined);
                      returnFocus.current = true;
                      setDraft(undefined);
                    }}
                  >
                    {t("Cancel", "取消")}
                  </Button>
                </div>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-col gap-3">
        {!busy && !items.length && failure === undefined ? (
          <EmptyState>
            <h2 className="ui-display m-0 text-lg text-foreground">
              {t("No Host Grants", "暂无主机连接授权")}
            </h2>
            <p className="mt-2 mb-0 max-w-sm">
              {t(
                "Create a Grant to give a member connection access. Existing access rules remain in effect.",
                "创建授权可授予成员连接权限。现有访问规则仍然有效。",
              )}
            </p>
          </EmptyState>
        ) : null}

        {items.map((item) => {
          const st = statusInfo(item);
          return (
            <article
              key={item.id}
              className="ui-surface flex flex-col gap-3 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                  <HostEgg
                    seed={item.id}
                    size="1.5rem"
                    active={st.code === "active"}
                    attention={st.code === "expired"}
                  />
                  <h2 className="m-0 text-sm font-medium wrap-anywhere text-foreground">
                    {memberName(item.data.membership)}
                  </h2>
                  <Badge
                    variant={
                      st.code === "active"
                        ? "primary"
                        : st.code === "expired"
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {st.label}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!editable}
                    onClick={(event) => {
                      opener.current = event.currentTarget;
                      void run((actions, epoch) => open(actions, epoch, item));
                    }}
                  >
                    {t("View / edit", "查看／编辑")}
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={!editable}
                    onClick={async () => {
                      const ticket = generation.current;
                      if (
                        !(await confirm(
                          t(
                            `Withdraw this Grant for ${memberName(item.data.membership)} on ${hostName(item.data.host)} as “${item.data.remote_user}”?\n\nWithdrawal stops new certificates under this Grant. It adds no certificates to the key revocation list (KRL).`,
                            `撤回成员 ${memberName(item.data.membership)} 以“${item.data.remote_user}”连接 ${hostName(item.data.host)} 的授权吗？\n\n此后不再依据该授权签发新证书。此操作不会将已签发的证书加入密钥撤销列表（KRL）。`,
                          ) + "\n\n" + sshAccess,
                          t("Withdraw Grant", "撤回授权"),
                        )) ||
                        ticket !== generation.current
                      )
                        return;
                      await run(async (actions, epoch) => {
                        await actions.withdraw(item);
                        if (epoch === generation.current) {
                          setReady(false);
                          setItems([]);
                          setNext(null);
                          setDraft(undefined);
                          setNotice(t("Grant withdrawn.", "授权已撤回。"));
                          await read(actions, epoch);
                        }
                      });
                    }}
                  >
                    {t("Withdraw", "撤回")}
                  </Button>
                </div>
              </div>
              <GrantPreview
                fields={item.data}
                member={memberName(item.data.membership)}
                host={hostName(item.data.host)}
              />
              <p className="select-text m-0 font-mono text-xs wrap-anywhere text-muted-foreground">
                {item.id}
              </p>
            </article>
          );
        })}
      </div>

      {next ? (
        <div>
          <Button
            variant="secondary"
            disabled={blocked || editing}
            onClick={() =>
              void run((actions, epoch) => read(actions, epoch, next))
            }
          >
            {t("Load more Grants", "加载更多授权")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
