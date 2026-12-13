// SPDX-License-Identifier: Apache-2.0
import { RefreshCw } from "lucide-react";
import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useConfirmation } from "~/components/scoplen/dialog";
import { EmptyState } from "~/components/scoplen/empty-state";
import { HostEgg } from "~/components/scoplen/host-egg";
import { Segmented } from "~/components/scoplen/segmented";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { useLocale } from "~/lib/locale";
import {
  AccessRequestActions,
  AccessRequestApi,
  requestPending,
  type RequestDecision,
} from "~/lib/protocol/access-requests";
import { requestFeedback } from "~/lib/protocol/feedback";
import type {
  AccessRequestResource,
  AccessRequestView,
} from "~/lib/protocol/generated/api";
import { RequestFailure, type TeamApi } from "~/lib/protocol/team";

export function RequestPreview({ item }: { item: AccessRequestResource }) {
  const { t } = useLocale();
  return (
    <dl className="select-text m-0 grid min-w-0 grid-cols-1 gap-3 rounded-md border border-border bg-inset/35 p-3 text-xs wrap-anywhere @xl:grid-cols-2">
      <div>
        <dt className="text-muted-foreground">
          {t("Requester Account", "申请者账号")}
        </dt>
        <dd className="m-0 font-mono text-foreground">
          {item.data.requester_account_id}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{t("Host", "主机")}</dt>
        <dd className="m-0 font-mono text-foreground">{item.data.host}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">
          {t("Exact remote username", "精确远程用户名")}
        </dt>
        <dd className="m-0 font-mono whitespace-break-spaces text-foreground">
          <bdi>{item.data.remote_user}</bdi>
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">
          {t("Duration (seconds)", "时长（秒）")}
        </dt>
        <dd className="m-0 font-mono text-foreground">
          {item.data.duration_seconds.toLocaleString()}
        </dd>
      </div>
      <div className="@xl:col-span-2">
        <dt className="text-muted-foreground">{t("Reason", "申请理由")}</dt>
        <dd className="m-0 whitespace-pre-wrap text-foreground">{item.data.reason}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">
          {t("Pending deadline (UTC)", "待审批截止时间（UTC）")}
        </dt>
        <dd className="m-0 font-mono text-foreground">
          <time dateTime={item.data.expires_at}>{item.data.expires_at}</time>
        </dd>
      </div>
      {item.data.decision ? (
        <>
          <div>
            <dt className="text-muted-foreground">
              {t("Decided by", "审批者")}
            </dt>
            <dd className="m-0 font-mono text-foreground">
              {item.data.decision.actor_account_id}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t("Decision time (UTC)", "审批时间（UTC）")}
            </dt>
            <dd className="m-0 font-mono text-foreground">
              <time dateTime={item.data.decision.decided_at}>
                {item.data.decision.decided_at}
              </time>
            </dd>
          </div>
        </>
      ) : null}
      {item.data.grant ? (
        <>
          <div>
            <dt className="text-muted-foreground">
              {t("Approved start (UTC)", "批准开始时间（UTC）")}
            </dt>
            <dd className="m-0 font-mono text-foreground">
              <time dateTime={item.data.grant.valid_from}>
                {item.data.grant.valid_from}
              </time>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t("Approved end (UTC)", "批准结束时间（UTC）")}
            </dt>
            <dd className="m-0 font-mono text-foreground">
              <time dateTime={item.data.grant.valid_until}>
                {item.data.grant.valid_until}
              </time>
            </dd>
          </div>
        </>
      ) : null}
    </dl>
  );
}

export function AccessRequestPanel({
  teamApi,
  organization,
  account,
  disabled,
  handle,
  onBusy,
}: {
  teamApi: TeamApi;
  organization: string;
  account: string;
  disabled: boolean;
  handle: RefObject<{ hasPending(): boolean } | null>;
  onBusy: (busy: boolean) => void;
}) {
  const { t } = useLocale();
  const { confirm, dialog } = useConfirmation();
  const [view, setView] = useState<AccessRequestView>("mine");
  const [items, setItems] = useState<AccessRequestResource[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [review, setReview] = useState<AccessRequestResource>();
  const [failure, setFailure] = useState<unknown>();
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(Date.now());
  const [, renderPending] = useState(0);
  const workflow = useRef<AccessRequestActions | null>(null);
  const generation = useRef(0);
  const running = useRef(false);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const selector = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const focus = useRef<"result" | "selector" | "opener" | null>(null);
  const polling = useRef(false);
  const revision = useRef(0);

  const pending = workflow.current?.pending;
  const reviewRequired = workflow.current?.reviewRequired ?? false;
  const blocked = disabled || busy;
  const actionable = !blocked && !pending && !reviewRequired;
  const selected = pending?.original ?? review;

  useImperativeHandle(handle, () => ({
    hasPending: () => Boolean(workflow.current?.pending),
  }), []);

  useLayoutEffect(() => {
    if (blocked || !focus.current) return;
    if (focus.current === "selector")
      selector.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
    else if (focus.current === "opener" && opener.current?.isConnected)
      opener.current.focus();
    else if (failure || notice || (reviewRequired && !pending)) feedback.current?.focus();
    else (heading.current ?? refreshButton.current)?.focus();
    focus.current = null;
  });

  const decisionName = (decision: RequestDecision) =>
    ({
      approve: t("Approve", "批准"),
      deny: t("Deny", "拒绝"),
      cancel: t("Cancel request", "取消申请"),
    })[decision];

  function statusName(item: AccessRequestResource) {
    if (item.data.status === "pending" && !requestPending(item, now))
      return t("Deadline passed", "已过截止时间");
    const names: Record<string, string> = {
      pending: t("Pending", "待审批"),
      approved: t("Approved", "已批准"),
      denied: t("Denied", "已拒绝"),
      expired: t("Expired", "已过期"),
      cancelled: t("Cancelled", "已取消"),
    };
    return names[item.data.status] ?? t("Unrecognized status", "未知状态");
  }

  async function read(
    actions: AccessRequestActions,
    epoch: number,
    cursor?: string,
  ) {
    actions.assertCurrent();
    const page = await actions.api.list(view, cursor);
    if (generation.current !== epoch) return;
    actions.reviewed();
    setItems((current) => (cursor ? [...current, ...page.items] : page.items));
    setNext(page.next_cursor);
    setReview(undefined);
  }

  function failed(error: unknown) {
    setFailure(error);
    setReview(undefined);
    if (error instanceof RequestFailure &&
        (error.code === "session_changed" || [401, 403, 404].includes(error.status))) {
      setItems([]);
      setNext(null);
    }
  }

  // Background inbox reads must not take focus or overtake a user action.
  const refreshInbox = useEffectEvent(async () => {
    const actions = workflow.current;
    if (!actions || disabled || running.current || polling.current) return;
    const ticket = revision.current;
    polling.current = true;
    try {
      actions.assertCurrent();
      const page = await actions.api.list(view);
      if (ticket !== revision.current) return;
      actions.assertCurrent();
      if (review) {
        const current = page.next_cursor && review.id > page.next_cursor
          ? await actions.api.get(review.id)
          : page.items.find((item) => item.id === review.id);
        if (ticket !== revision.current) return;
        actions.assertCurrent();
        if (!current || current.etag !== review.etag || current.data.status !== review.data.status) {
          setReview(undefined);
          setNotice(t(
            "The request changed or left this view. Review its current details before acting.",
            "申请已变更或不在当前列表中。请先查看最新申请，再进行操作。",
          ));
        }
      }
      setItems(page.items);
      setNext(page.next_cursor);
      if (!actions.pending && !actions.reviewRequired) setFailure(undefined);
    } catch (error) {
      if (ticket === revision.current) failed(error);
    } finally {
      if (workflow.current === actions) polling.current = false;
    }
  });

  async function run(
    action: (actions: AccessRequestActions, epoch: number) => Promise<void>,
  ) {
    const actions = workflow.current;
    const epoch = generation.current;
    if (!actions || running.current || disabledRef.current) return;
    revision.current++;
    running.current = true;
    setBusy(true);
    onBusy(true);
    setFailure(undefined);
    setNotice("");
    try {
      actions.assertCurrent();
      await action(actions, epoch);
    } catch (error) {
      if (generation.current === epoch) failed(error);
    } finally {
      if (generation.current === epoch) {
        running.current = false;
        focus.current = "result";
        setBusy(false);
        onBusy(false);
        renderPending((value) => value + 1);
      }
    }
  }

  useEffect(() => {
    const actions = new AccessRequestActions(
      new AccessRequestApi(teamApi.transport, organization, account),
    );
    const epoch = ++generation.current;
    workflow.current = actions;
    running.current = true;
    polling.current = false;
    setBusy(true);
    onBusy(true);
    setItems([]);
    setNext(null);
    setReview(undefined);
    setFailure(undefined);
    setNotice("");
    void read(actions, epoch)
      .catch((error: unknown) => {
        if (generation.current === epoch) setFailure(error);
      })
      .finally(() => {
        if (generation.current === epoch) {
          running.current = false;
          setBusy(false);
          onBusy(false);
        }
      });
    const refresh = window.setInterval(() => void refreshInbox(), 60_000);
    const clock = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      ++generation.current;
      revision.current++;
      actions.dispose();
      running.current = false;
      onBusy(false);
      window.clearInterval(refresh);
      window.clearInterval(clock);
    };
  }, [teamApi, organization, account, view, onBusy]);

  async function open(
    actions: AccessRequestActions,
    epoch: number,
    item: AccessRequestResource,
  ) {
    const current = await actions.api.get(item.id);
    if (generation.current !== epoch) return;
    actions.reviewed();
    setReview(current);
    setNotice("");
  }

  async function decide(decision: RequestDecision) {
    if (!review) return;
    await run(async (actions, epoch) => {
      await actions.decide(review, decision);
      if (generation.current !== epoch) return;
      setNotice(t("Request action confirmed.", "申请操作已确认。"));
      setReview(undefined);
      setItems([]);
      setNext(null);
      await read(actions, epoch);
    });
  }

  return (
    <section
      className="@container flex min-w-0 flex-col gap-4"
      aria-label={t("Access requests", "访问申请")}
      aria-busy={busy}
    >
      {dialog}
      <p className="select-text m-0 text-sm text-muted-foreground">
        {t(
          "Review requests for temporary access to one Host. Approval records a finite permission; current policy still decides new SSH connections. Use the desktop app to request access and connect.",
          "查看单台主机的临时访问申请。批准会记录限时权限；新的 SSH 连接仍由当前策略决定。请在桌面端申请访问并连接。",
        )}
      </p>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-xs flex-1" ref={selector}>
          <Segmented<AccessRequestView>
            legend={t("Request view", "申请列表")}
            value={view}
            disabled={blocked || Boolean(pending)}
            onChange={(nextView) => {
              focus.current = "selector";
              setBusy(true);
              setView(nextView);
            }}
            options={[
              { value: "mine", label: t("My requests", "我的申请") },
              { value: "approvals", label: t("Approvals", "待我审批") },
            ]}
          />
        </div>
        <Button
          ref={refreshButton}
          variant="secondary"
          size="sm"
          disabled={blocked}
          onClick={() => void run((actions, epoch) => read(actions, epoch))}
        >
          <RefreshCw aria-hidden="true" className="size-3.5" />
          {busy ? t("Loading…", "加载中…") : t("Refresh requests", "刷新申请")}
        </Button>
      </div>

      <p className="m-0 text-xs text-muted-foreground">
        {t(
          "Refreshes every 60 seconds while open, including an empty inbox. Requester and Host IDs are shown without looking up hidden directory details.",
          "打开期间每 60 秒刷新一次，包括空列表。申请者与主机显示 ID，不会查询隐藏的目录详情。",
        )}
      </p>

      {failure !== undefined ? (
        <Alert variant="destructive" role="alert" className="text-foreground">
          <div ref={feedback} tabIndex={-1} className="select-text wrap-anywhere">
            {failure instanceof RequestFailure && failure.code === "session_changed"
              ? t("This session ended. Sign in to review requests again.", "会话已结束。请重新登录并查看申请。")
              : requestFeedback(failure, t)}
          </div>
        </Alert>
      ) : null}

      {notice ? (
        <Alert variant="info" role="status">
          <div ref={failure === undefined ? feedback : undefined} tabIndex={-1} className="select-text">
            {notice}
          </div>
        </Alert>
      ) : null}

      {reviewRequired && !pending ? (
        <Alert variant="info">
          <div ref={failure === undefined && !notice ? feedback : undefined} tabIndex={-1}>
            {t(
              "Refresh and review the current request before another action.",
              "请刷新并查看当前申请后，再执行操作。",
            )}
          </div>
        </Alert>
      ) : null}

      {pending ? (
        <Alert variant="destructive" className="text-foreground">
          <AlertDescription className="select-text flex flex-col gap-3">
            <p className="m-0">
              {t(
                "The original action is unconfirmed. Confirmation sends only its original operation; it never creates a new decision. Leaving this workspace loses this confirmation context.",
                "原操作尚未确认。确认只会发送原操作，不会创建新的审批。离开此工作区将丢失此确认上下文。",
              )}
            </p>
            <p className="m-0 font-medium">
              {t("Original action", "原操作")}: {decisionName(pending.decision)}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={blocked || now >= pending.deadline}
                onClick={() =>
                  void run(async (actions, epoch) => {
                    await actions.confirm();
                    if (generation.current !== epoch) return;
                    setItems([]);
                    setNext(null);
                    setNotice(
                      t(
                        "Original action confirmed. Approval history does not prove current access.",
                        "原操作已确认。批准历史不代表当前仍有访问权限。",
                      ),
                    );
                    await read(actions, epoch);
                  })
                }
              >
                {t("Confirm original action", "确认原操作")}
              </Button>
              <Button
                variant="ghost"
                disabled={blocked}
                onClick={() =>
                  void (async () => {
                    const actions = workflow.current;
                    const epoch = generation.current;
                    if (
                      (await confirm(
                        t(
                          "Discard this local confirmation? This does not cancel or undo the server operation. Refresh and review current state afterwards.",
                          "放弃本地确认上下文吗？这不会取消或撤销服务端操作。之后请刷新并查看当前状态。",
                        ),
                      )) &&
                      generation.current === epoch &&
                      actions?.pending === pending &&
                      !running.current &&
                      !disabledRef.current
                    ) {
                      actions.discard();
                      focus.current = "result";
                      setNotice("");
                      setFailure(undefined);
                      setReview(undefined);
                      renderPending((value) => value + 1);
                    }
                  })()
                }
              >
                {t("Discard local confirmation", "放弃本地确认")}
              </Button>
            </div>
            {now >= pending.deadline ? (
              <p className="m-0 font-medium">
                {t(
                  "The confirmation window has ended. Discard the local context, then refresh and review.",
                  "确认期限已结束。请放弃本地上下文，再刷新并查看当前状态。",
                )}
              </p>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {selected ? (
        <Card className="scoplen-rise" aria-labelledby="request-review-title">
          <CardHeader>
            <h2
              id="request-review-title"
              ref={heading}
              tabIndex={-1}
              className="ui-display m-0 text-base leading-snug"
            >
              {t("Review request", "查看申请")}
            </h2>
            <Badge variant="outline">{statusName(selected)}</Badge>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="select-text m-0 font-mono text-xs wrap-anywhere text-muted-foreground">
              {selected.id}
            </p>
            <RequestPreview item={selected} />
            {selected.data.grant ? (
              <Alert variant="info">
                <AlertDescription className="text-xs">
                  {t(
                    "This interval records the original approval. It does not show whether the Grant is still active or permit a connection by itself.",
                    "此时间段记录原始批准，不代表授权目前仍有效，也不能单独用于连接。",
                  )}
                </AlertDescription>
              </Alert>
            ) : null}
            {!pending ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {requestPending(selected, now) &&
                  (selected.data.requester_account_id === account ? (
                    <Button
                      variant="destructive"
                      disabled={!actionable}
                      onClick={() => void decide("cancel")}
                    >
                      {t("Cancel request", "取消申请")}
                    </Button>
                  ) : (
                    <>
                      <Button
                        variant="primary"
                        disabled={!actionable}
                        onClick={() => void decide("approve")}
                      >
                        {t("Approve", "批准")}
                      </Button>
                      <Button
                        variant="destructive"
                        disabled={!actionable}
                        onClick={() => void decide("deny")}
                      >
                        {t("Deny", "拒绝")}
                      </Button>
                    </>
                  ))}
                <Button
                  variant="secondary"
                  disabled={blocked}
                  onClick={() => {
                    revision.current++;
                    focus.current = "opener";
                    setReview(undefined);
                  }}
                >
                  {t("Close review", "关闭详情")}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-col gap-2">
        {items.map((item) => (
          <article
            key={item.id}
            className="ui-surface flex flex-wrap items-center justify-between gap-4 px-4 py-3"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <HostEgg
                seed={item.data.host}
                size="1.5rem"
                active={selected?.id === item.id}
              />
              <div className="min-w-0">
                <h2 className="select-text m-0 truncate font-mono text-sm font-medium text-foreground">
                  {item.data.host}
                </h2>
                <p className="select-text mt-0.5 mb-0 font-mono text-xs wrap-anywhere text-muted-foreground">
                  <bdi className="whitespace-break-spaces">{item.data.remote_user}</bdi> · {statusName(item)} ·{" "}
                  <time dateTime={item.data.expires_at}>
                    {item.data.expires_at}
                  </time>
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={blocked || Boolean(pending)}
              onClick={(event) => {
                opener.current = event.currentTarget;
                void run((actions, epoch) => open(actions, epoch, item));
              }}
            >
              {t("Review request", "查看申请")}
            </Button>
          </article>
        ))}
      </div>

      {!busy && !failure && items.length === 0 ? (
        <EmptyState>
          <h2 className="ui-display m-0 text-lg text-foreground">
            {view === "mine"
              ? t("No requests yet", "暂无申请")
              : t(
                  "No requests awaiting your approval",
                  "暂无待您审批的申请",
                )}
          </h2>
          <p className="mt-2 mb-0 max-w-sm">
            {view === "mine"
              ? t(
                  "Request access from the desktop app after a team connection is denied.",
                  "团队连接被拒绝后，可在桌面端申请访问。",
                )
              : t(
                  "Only pending requests you can currently approve appear here. Refresh to check for new requests.",
                  "此处仅显示您当前可以审批的待处理申请。可刷新查看新申请。",
                )}
          </p>
        </EmptyState>
      ) : null}

      {next ? (
        <div>
          <Button
            variant="secondary"
            disabled={blocked || Boolean(pending)}
            onClick={() =>
              void run((actions, epoch) => read(actions, epoch, next))
            }
          >
            {t("Load more requests", "加载更多申请")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
