// SPDX-License-Identifier: Apache-2.0
import { CheckCircle2, ChevronRight, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "~/components/scoplen/empty-state";
import { Segmented } from "~/components/scoplen/segmented";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { FieldGroup, FormField } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { useLocale } from "~/lib/locale";
import {
  AuditApi,
  AuditInputError,
  auditRange,
  emptyAuditFilters,
  type AuditFilters,
} from "~/lib/protocol/audit";
import type { AuditEvent, AuditVerification } from "~/lib/protocol/generated/api";
import { RequestFailure, type AccountTransport } from "~/lib/protocol/team";

function sessionEnded(error: RequestFailure) {
  return (
    error.status === 401 ||
    ["sign_in_required", "session_ended", "refresh_sign_in_required"].includes(error.code)
  );
}

export function AuditPanel({
  transport,
  organization,
  disabled,
}: {
  transport: AccountTransport;
  organization: string;
  disabled: boolean;
}) {
  const { t } = useLocale();
  const api = useMemo(() => new AuditApi(transport), [transport]);
  const [filters, setFilters] = useState(emptyAuditFilters);
  const [applied, setApplied] = useState(emptyAuditFilters);
  const [items, setItems] = useState<AuditEvent[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [verified, setVerified] = useState<AuditVerification>();
  const generation = useRef(0);
  const running = useRef(false);
  const timeline = useRef<HTMLOListElement>(null);
  const emptyHeading = useRef<HTMLHeadingElement>(null);
  const problem = useRef<HTMLParagraphElement>(null);
  const verification = useRef<HTMLHeadingElement>(null);
  const focusAfter = useRef<number | "verify" | null>(null);
  const locked = disabled || busy;
  const unknown = t("Unknown / not recorded", "未知／未记录");

  useLayoutEffect(() => {
    if (locked || focusAfter.current === null) return;
    const target = focusAfter.current;
    focusAfter.current = null;
    if (failure !== undefined) problem.current?.focus();
    else if (target === "verify") verification.current?.focus();
    else if (!items.length) emptyHeading.current?.focus();
    else timeline.current?.children[target]?.querySelector("summary")?.focus();
  });

  const outcomeNames = {
    success: t("Success", "成功"),
    failure: t("Failure", "失败"),
    unknown: t("Unknown", "未知"),
  };

  const categoryNames = {
    authentication: t("Authentication", "身份认证"),
    authorization: t("Authorization", "权限授权"),
    account_change: t("Account change", "账号变更"),
    scoplen: t("Inventory", "资产"),
    unknown: t("Unknown", "未知"),
  };

  async function read(
    action: (current: () => boolean) => Promise<void>,
    clear: () => void,
  ) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    const ticket = ++generation.current;
    const session = transport.sessionGeneration;
    try {
      await action(() => {
        if (ticket !== generation.current) return false;
        if (transport.sessionGeneration !== session)
          throw new RequestFailure("session_ended");
        return true;
      });
    } catch (error) {
      if (ticket === generation.current) {
        const failure = transport.sessionGeneration === session
          ? error
          : new RequestFailure("session_ended");
        setFailure(failure);
        clear();
        if (
          failure instanceof RequestFailure &&
          (sessionEnded(failure) || failure.status === 403 || failure.status === 404)
        ) {
          setItems([]);
          setNext(null);
          setLoaded(false);
          setVerified(undefined);
        }
      }
    } finally {
      if (ticket === generation.current) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  async function load(selected: AuditFilters, cursor?: string, initial = false) {
    await read(
      async (current) => {
        focusAfter.current = initial ? null : cursor ? items.length : 0;
        if (!cursor) {
          setItems([]);
          setNext(null);
          setLoaded(false);
          setVerified(undefined);
        }
        const page = await api.list(organization, selected, cursor);
        if (!current()) return;
        setItems((previous) =>
          cursor ? [...previous, ...page.items] : page.items,
        );
        setNext(page.next_cursor);
        setApplied(selected);
        setLoaded(true);
      },
      () => {
        if (!cursor) setLoaded(false);
      },
    );
  }

  useEffect(() => {
    setFilters(emptyAuditFilters());
    setApplied(emptyAuditFilters());
    setFrom("");
    setTo("");
    void load(emptyAuditFilters(), undefined, true);
    return () => {
      generation.current++;
      running.current = false;
    };
  }, [api, organization]);

  function feedback(error: unknown): string {
    if (error instanceof AuditInputError) {
      const fields: Record<AuditInputError["field"], string> = {
        fromTime: t(
          "Use a UTC time such as 2026-11-01T00:00:00Z, with at most three normalized fractional digits.",
          "起始时间请使用 UTC 格式，例如 2026-11-01T00:00:00Z；小数部分最多三位并省略末尾的零。",
        ),
        beforeTime: t(
          "Use a normalized UTC end time later than the start time.",
          "结束时间请使用规范 UTC 格式，并晚于起始时间。",
        ),
        actor: t(
          "Enter the recorded Account UUID shown in an event's details.",
          "请输入事件详情中记录的账号 UUID。",
        ),
        resource: t(
          "Enter a resource kind and UUID, for example host: followed by its UUID.",
          "请输入资源类型和 UUID，例如 host: 后接主机 UUID。",
        ),
        eventClass: t(
          "Enter an exact event class, for example organization.inventory_created.",
          "请输入完整事件类别，例如 organization.inventory_created。",
        ),
        outcome: t("Choose one of the available outcomes.", "请选择一个可用结果。"),
        range: t(
          "Choose positive sequence numbers in ascending order, covering at most 4,096 events.",
          "请选择递增的正整数序号，每次最多验证 4,096 条事件。",
        ),
      };
      return fields[error.field];
    }
    if (error instanceof RequestFailure) {
      const reference = error.requestId ? ` (${error.requestId})` : "";
      if (sessionEnded(error))
        return (
          t(
            "Your session has ended. Sign in again to read this team's audit.",
            "会话已结束，请重新登录以读取团队审计。",
          ) + reference
        );
      if (error.status === 403)
        return (
          t(
            "Your current session or team permissions do not allow audit reads. Ask an Owner to review access; a session created before audit access was added needs a fresh sign-in.",
            "当前会话或团队权限不允许读取审计。请联系所有者检查权限；审计权限加入前创建的会话需要重新登录。",
          ) + reference
        );
      if (error.status === 404)
        return (
          t(
            "This team is no longer available to your Account. Refresh your teams or choose another team.",
            "此团队已不可用。请刷新团队列表或选择其他团队。",
          ) + reference
        );
      if (error.status === 400 || error.status === 413)
        return (
          t(
            "This selection cannot be read within the audit limits. Reduce the range or review the filters, then try again.",
            "当前选择超出审计读取范围。请缩小区间或检查筛选条件后重试。",
          ) + reference
        );
      if (error.status === 429)
        return (
          t(
            "Audit reads are temporarily rate limited. Wait before refreshing.",
            "审计读取暂时受到限流，请稍后刷新。",
          ) + reference
        );
      if (error.status === 503)
        return (
          t(
            "Audit storage is unavailable. Refresh later; no verification result was obtained.",
            "审计存储暂不可用，请稍后重试；此次未取得验证结果。",
          ) + reference
        );
      if (error.code === "invalid_response")
        return (
          t(
            "The audit response could not be validated. Refresh to request it again.",
            "审计响应未通过校验，请刷新以重新读取。",
          ) + reference
        );
    }
    return t(
      "The audit read could not finish. Check the connection and try again.",
      "审计读取未完成，请检查连接后重试。",
    );
  }

  function setFilter(field: keyof AuditFilters, value: string) {
    setFilters((previous) => ({ ...previous, [field]: value }));
  }

  return (
    <div className="flex flex-col gap-5" aria-busy={busy}>
      {import.meta.env.DEV && transport.origin === "https://demo.scoplen.internal" ? (
        <Alert variant="info">
          <AlertDescription>
            {t(
              "Sample audit data. Range results illustrate the controls. No deployment signatures are checked here.",
              "此处使用示例审计数据，区间结果仅用于演示操作，未检查真实部署的签名。",
            )}
          </AlertDescription>
        </Alert>
      ) : null}
      <p className="select-text m-0 text-sm text-muted-foreground">
        {t(
          "Read the team's recorded activity and verify original event intervals. Unknown attribution stays unknown; event details do not resolve historical actors to current usernames.",
          "查看团队已记录的活动，并验证原始事件区间。未知归属会明确保留；历史操作者不会被替换为当前用户名。",
        )}
      </p>

      <Card>
        <CardContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!locked) void load({ ...filters });
            }}
          >
            <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">
              <FieldGroup>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <FormField
                    label={t("From (UTC, inclusive)", "起始时间（UTC，包含）")}
                  >
                    <Input
                      className="font-mono text-xs"
                      value={filters.fromTime}
                      onChange={(event) =>
                        setFilter("fromTime", event.target.value)
                      }
                      placeholder="2026-11-01T00:00:00Z"
                      spellCheck={false}
                    />
                  </FormField>
                  <FormField
                    label={t(
                      "Before (UTC, exclusive)",
                      "结束时间（UTC，不包含）",
                    )}
                  >
                    <Input
                      className="font-mono text-xs"
                      value={filters.beforeTime}
                      onChange={(event) =>
                        setFilter("beforeTime", event.target.value)
                      }
                      placeholder="2026-11-02T00:00:00Z"
                      spellCheck={false}
                    />
                  </FormField>
                  <FormField
                    label={t(
                      "Recorded actor Account ID",
                      "已记录的操作者账号 ID",
                    )}
                  >
                    <Input
                      className="font-mono text-xs"
                      value={filters.actor}
                      onChange={(event) => setFilter("actor", event.target.value)}
                      spellCheck={false}
                    />
                  </FormField>
                  <FormField
                    label={t("Resource (kind:UUID)", "资源（类型:UUID）")}
                  >
                    <Input
                      className="font-mono text-xs"
                      value={filters.resource}
                      onChange={(event) =>
                        setFilter("resource", event.target.value)
                      }
                      spellCheck={false}
                    />
                  </FormField>
                  <FormField label={t("Exact event class", "完整事件类别")}>
                    <Input
                      className="font-mono text-xs"
                      value={filters.eventClass}
                      onChange={(event) =>
                        setFilter("eventClass", event.target.value)
                      }
                      spellCheck={false}
                    />
                  </FormField>
                  <Segmented<AuditFilters["outcome"]>
                    legend={t("Outcome", "结果")}
                    value={filters.outcome}
                    disabled={locked}
                    onChange={(outcome) => setFilter("outcome", outcome)}
                    options={[
                      { value: "", label: t("All", "全部") },
                      { value: "success", label: outcomeNames.success },
                      { value: "failure", label: outcomeNames.failure },
                      { value: "unknown", label: outcomeNames.unknown },
                    ]}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" variant="primary" size="sm" disabled={locked}>
                    <Search aria-hidden="true" className="size-3.5" />
                    {t("Search audit", "查询审计")}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={locked}
                    onClick={() => void load({ ...applied })}
                  >
                    <RefreshCw aria-hidden="true" className="size-3.5" />
                    {t("Refresh results", "刷新结果")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={locked}
                    onClick={() => {
                      const empty = emptyAuditFilters();
                      setFilters(empty);
                      void load(empty);
                    }}
                  >
                    {t("Clear filters", "清除筛选")}
                  </Button>
                </div>
              </FieldGroup>
            </fieldset>
          </form>
        </CardContent>
      </Card>

      {failure !== undefined ? (
        <Alert variant="destructive" role="alert" className="text-foreground">
          <AlertDescription className="select-text">
            <p ref={problem} tabIndex={-1} className="m-0">
              {feedback(failure)}
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      {busy ? (
        <p className="m-0 text-xs text-muted-foreground" role="status">
          {t("Reading audit…", "正在读取审计…")}
        </p>
      ) : null}

      {loaded && items.length === 0 ? (
        <EmptyState>
          <h2 ref={emptyHeading} tabIndex={-1} className="ui-display m-0 text-lg text-foreground">
            {t("No matching events", "没有匹配事件")}
          </h2>
          <p className="mt-2 mb-0 max-w-sm">
            {t(
              "Clear or adjust the filters, or refresh after new team activity.",
              "可清除或调整筛选条件，或在团队产生新活动后刷新。",
            )}
          </p>
        </EmptyState>
      ) : null}

      <ol
        ref={timeline}
        className="m-0 flex list-none flex-col gap-2 p-0"
        aria-label={t("Audit timeline, newest first", "审计时间线，由新到旧")}
      >
        {items.map((item) => (
          <li
            key={item.sequence}
            className="ui-surface overflow-hidden px-4 py-3"
          >
            <details className="group">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 group-open:rotate-90" />
                  <span className="font-mono text-xs text-primary">
                    #{item.sequence}
                  </span>
                  <span className="select-text truncate font-mono text-xs sm:text-sm">
                    {item.event_class ?? t("Unclassified event", "未分类事件")}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <time
                    dateTime={item.occurred_at}
                    className="select-text font-mono text-xs text-muted-foreground"
                  >
                    {item.occurred_at}
                  </time>
                  <Badge
                    variant={
                      item.outcome === "success"
                        ? "primary"
                        : item.outcome === "failure"
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {outcomeNames[item.outcome]}
                  </Badge>
                </span>
              </summary>
              <dl className="select-text mt-3 mb-0 grid gap-2 border-t border-border pt-3 text-xs sm:grid-cols-2">
                {[
                  [t("Category", "分类"), categoryNames[item.category]],
                  [t("Event class", "事件类别"), item.event_class ?? unknown],
                  [
                    t("Recorded actor Account ID", "已记录的操作者账号 ID"),
                    item.actor_account_id ?? unknown,
                  ],
                  [
                    t("Recorded Device ID", "已记录的设备 ID"),
                    item.actor_device_id ?? unknown,
                  ],
                  [
                    t("Recorded browser family ID", "已记录的浏览器会话族 ID"),
                    item.actor_browser_family_id ?? unknown,
                  ],
                  [
                    t("Resource", "资源"),
                    item.resource
                      ? `${item.resource.kind}:${item.resource.id}`
                      : unknown,
                  ],
                  [t("Organization ID", "组织 ID"), item.organization_id],
                  [t("Previous hash", "前序哈希"), item.previous_hash],
                  [t("Event hash", "事件哈希"), item.event_hash],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="m-0 font-mono break-all text-foreground">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          </li>
        ))}
      </ol>

      {next ? (
        <div>
          <Button
            variant="secondary"
            disabled={locked}
            onClick={() => void load({ ...applied }, next)}
          >
            {t("Load earlier events", "加载更早事件")}
          </Button>
        </div>
      ) : null}

      <Card aria-labelledby="audit-verify-heading">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="audit-verify-heading" className="ui-display m-0 text-base leading-snug">
            {t("Verify a sequence range", "验证序号区间")}
          </h2>
          <Badge variant="outline">{t("Ed25519 checkpoint", "Ed25519 检查点")}</Badge>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="select-text m-0 text-xs leading-relaxed text-muted-foreground">
            {t(
              "Verification includes every event between these sequence numbers, even when search filters hide some rows. Read up to 4,096 events per interval; verify adjacent intervals separately for larger ranges.",
              "验证会包含两端序号之间的全部事件，包括被查询条件隐藏的记录。每个区间最多 4,096 条事件；更大的范围请分为相邻区间验证。",
            )}
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (locked) return;
              void read(
                async (current) => {
                  focusAfter.current = "verify";
                  setVerified(undefined);
                  const selected = auditRange(from.trim(), to.trim());
                  const result = await api.verify(organization, selected);
                  if (current()) setVerified(result);
                },
                () => setVerified(undefined),
              );
            }}
          >
            <fieldset disabled={locked} className="m-0 border-0 p-0">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label={t("From sequence", "起始序号")}>
                  <Input
                    inputMode="numeric"
                    className="font-mono"
                    value={from}
                    onChange={(event) => {
                      setFrom(event.target.value);
                      setVerified(undefined);
                    }}
                    required
                    spellCheck={false}
                  />
                </FormField>
                <FormField label={t("Through sequence", "结束序号")}>
                  <Input
                    inputMode="numeric"
                    className="font-mono"
                    value={to}
                    onChange={(event) => {
                      setTo(event.target.value);
                      setVerified(undefined);
                    }}
                    required
                    spellCheck={false}
                  />
                </FormField>
              </div>
              <div className="mt-4">
                <Button
                  type="submit"
                  variant="secondary"
                  disabled={locked || !from.trim() || !to.trim()}
                >
                  {t("Verify range", "验证区间")}
                </Button>
              </div>
            </fieldset>
          </form>

          {verified ? (
            <Alert
              variant={verified.valid ? "info" : "destructive"}
              role="status"
              className="text-foreground"
            >
              <h3
                ref={verification}
                tabIndex={-1}
                className="m-0 flex items-center gap-2 text-sm font-semibold leading-snug"
              >
                {verified.valid ? (
                  <CheckCircle2
                    aria-hidden="true"
                    className="size-4 text-primary"
                  />
                ) : (
                  <ShieldAlert aria-hidden="true" className="size-4 text-attention" />
                )}
                {verified.valid
                  ? t("Hash chain verified", "哈希链验证通过")
                  : t("Hash chain verification failed", "哈希链验证失败")}
              </h3>
              <AlertDescription className="select-text flex flex-col gap-2">
                <p className="m-0">
                  {t("Sequence interval", "序号区间")}:{" "}
                  <span className="font-mono">
                    {verified.from_sequence}–{verified.to_sequence}
                  </span>{" "}
                  · {t("Verified events", "已验证事件")}:{" "}
                  {verified.checked_events}
                </p>
                {!verified.valid ? (
                  <p className="m-0 font-medium">
                    {t("First failed sequence", "首个失败序号")}:{" "}
                    {verified.failure_sequence}.{" "}
                    {t(
                      "This result makes no signature-coverage claim. Contact the deployment operator to investigate.",
                      "此结果不声明任何签名覆盖范围。请联系部署运维人员排查。",
                    )}
                  </p>
                ) : (
                  <>
                    {verified.checkpoint ? (
                      <p className="m-0">
                        {t(
                          "Included signed checkpoint through sequence",
                          "本区间内已签名检查点覆盖至序号",
                        )}
                        :{" "}
                        <span className="font-mono">
                          {verified.checkpoint.sequence}
                        </span>{" "}
                        · {t("Signed at", "签名时间")}:{" "}
                        <time
                          dateTime={verified.checkpoint.signed_at}
                          className="font-mono"
                        >
                          {verified.checkpoint.signed_at}
                        </time>
                      </p>
                    ) : (
                      <p className="m-0 font-medium">
                        {t(
                          "No checkpoint is included in this interval. Extend the selection or verify adjacent intervals to examine further signature evidence.",
                          "本区间内没有检查点。可扩大选择或验证相邻区间以查看进一步的签名证据。",
                        )}
                      </p>
                    )}
                    {verified.uncheckpointed_from_sequence ? (
                      <p className="m-0 font-medium">
                        {t(
                          "Not covered by a checkpoint in this interval",
                          "未被本区间内检查点覆盖",
                        )}
                        :{" "}
                        <span className="font-mono">
                          {verified.uncheckpointed_from_sequence}–
                          {verified.to_sequence}
                        </span>
                        .{" "}
                        {t(
                          "This can be the newest tail awaiting its checkpoint; an older interval may be covered by a later checkpoint.",
                          "这可能是等待生成检查点的最新尾部；历史区间也可能由更晚的检查点覆盖。",
                        )}
                      </p>
                    ) : null}
                    <details className="mt-1">
                      <summary className="cursor-pointer font-medium">
                        {t("Verification evidence", "验证证据")}
                      </summary>
                      <dl className="mt-2 mb-0 grid gap-2 text-xs">
                        <div>
                          <dt className="text-muted-foreground">
                            {t("Previous hash", "前序哈希")}
                          </dt>
                          <dd className="m-0 font-mono break-all">
                            {verified.previous_hash}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">
                            {t("Head hash", "末端哈希")}
                          </dt>
                          <dd className="m-0 font-mono break-all">
                            {verified.head_hash}
                          </dd>
                        </div>
                        {verified.checkpoint ? (
                          <>
                            <div>
                              <dt className="text-muted-foreground">
                                {t("Checkpoint hash", "检查点哈希")}
                              </dt>
                              <dd className="m-0 font-mono break-all">
                                {verified.checkpoint.head_hash}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-muted-foreground">
                                {t("Checkpoint signature", "检查点签名")}
                              </dt>
                              <dd className="m-0 font-mono break-all">
                                {verified.checkpoint.signature}
                              </dd>
                            </div>
                          </>
                        ) : null}
                      </dl>
                    </details>
                  </>
                )}
              </AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
