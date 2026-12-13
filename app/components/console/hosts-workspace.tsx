// SPDX-License-Identifier: Apache-2.0
import { Edit2, Plus, Star, Trash2, X } from "lucide-react";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { EmptyState } from "~/components/scoplen/empty-state";
import { HostEgg } from "~/components/scoplen/host-egg";
import { Pick } from "~/components/scoplen/pick";
import { SearchField } from "~/components/scoplen/search-field";
import { Tag } from "~/components/scoplen/tag";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { useLocale } from "~/lib/locale";
import type { ResourcesByKind } from "~/lib/protocol/team";
import { cn } from "~/lib/utils";

type HostResource = ResourcesByKind["hosts"];
type LoginResource = ResourcesByKind["access-profiles"];
type HostGroupResource = ResourcesByKind["host-groups"];
type RouteResource = ResourcesByKind["routes"];

export function HostsWorkspace({
  hosts,
  logins,
  hostGroups,
  routes,
  busy,
  disabled,
  onEdit,
  onDelete,
  onCreateLogin,
}: {
  hosts: HostResource[];
  logins: LoginResource[];
  hostGroups: HostGroupResource[];
  routes: RouteResource[];
  busy: boolean;
  disabled: boolean;
  onEdit: (host: HostResource) => void;
  onDelete: (host: HostResource) => void;
  onCreateLogin: (hostId: string) => void;
}) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [blinks, setBlinks] = useState<Record<string, number>>({});
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return hosts;
    return hosts.filter((h) => {
      const f = h.data.fields;
      return (
        f.name.toLowerCase().includes(q) ||
        f.address.toLowerCase().includes(q) ||
        h.id.toLowerCase().includes(q)
      );
    });
  }, [hosts, query]);

  const selected = useMemo(
    () => hosts.find((h) => h.id === selectedId) ?? null,
    [hosts, selectedId],
  );

  const groupNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of hostGroups) map.set(g.id, g.data.fields.name);
    return map;
  }, [hostGroups]);

  const routeNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of routes) map.set(r.id, r.data.fields.name);
    return map;
  }, [routes]);

  function onListKeyDown(event: KeyboardEvent) {
    if (
      event.key === "/" &&
      !(event.target instanceof HTMLInputElement) &&
      !(event.target instanceof HTMLTextAreaElement)
    ) {
      event.preventDefault();
      searchRef.current?.focus();
    }
  }

  function moveSelection(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const target =
      event.key === "ArrowDown"
        ? index + 1
        : event.key === "ArrowUp"
          ? index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? filtered.length - 1
              : null;
    if (target === null || target < 0 || target >= filtered.length) return;
    event.preventDefault();
    const buttons =
      listRef.current?.querySelectorAll<HTMLButtonElement>("[data-host]");
    buttons?.[target]?.focus();
    setSelectedId(filtered[target]!.id);
  }

  return (
    <div
      className="flex flex-col gap-4 lg:flex-row lg:items-start"
      onKeyDown={onListKeyDown}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SearchField
            ref={searchRef}
            label={t("Search hosts", "搜索主机")}
            placeholder={t("Filter by name, address or ID…", "按名称、地址或 ID 筛选…")}
            clearLabel={t("Clear search", "清除搜索")}
            value={query}
            onChange={setQuery}
            className="min-w-48 flex-1 sm:max-w-sm"
          />
          <Badge variant="outline" className="tabular-nums">
            {filtered.length} {t("hosts", "台主机")}
          </Badge>
        </div>

        {filtered.length === 0 && !busy ? (
          query.trim() ? (
            <EmptyState mood="awake" look={{ x: -0.7, y: 0.2 }}>
              <p className="m-0 wrap-anywhere">
                {t(
                  `No hosts match “${query.trim()}”.`,
                  `没有匹配「${query.trim()}」的主机。`,
                )}
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="mt-3"
                onClick={() => setQuery("")}
              >
                {t("Clear search", "清除搜索")}
              </Button>
            </EmptyState>
          ) : (
            <EmptyState mood="awake" look={{ x: 0, y: -0.6 }} large>
              <h2 className="ui-display m-0 text-lg text-foreground">
                {t("No resources loaded", "尚未加载资源")}
              </h2>
              <p className="mt-2 mb-0 max-w-sm">
                {t(
                  "Refresh the permitted view or create a resource when you have management permission. An empty list does not reveal hidden resources or confirm a lost mutation.",
                  "可刷新已获许可的列表，或在拥有管理权限时创建资源。空列表不会披露隐藏资源，也不能确认丢失的修改结果。",
                )}
              </p>
            </EmptyState>
          )
        ) : (
          <ul
            ref={listRef}
            aria-label={t("Hosts", "主机")}
            className="m-0 flex list-none flex-col gap-1.5 p-0"
          >
            {filtered.map((host, index) => {
              const isSelected = host.id === selected?.id;
              const f = host.data.fields;
              const missingDefault = !f.default_profile;
              const groupIds = Object.keys(f.groups ?? {});

              return (
                <li
                  key={host.id}
                  onPointerEnter={() =>
                    setBlinks((prev) => ({
                      ...prev,
                      [host.id]: (prev[host.id] ?? 0) + 1,
                    }))
                  }
                  className={cn(
                    "group relative flex flex-col rounded-lg border-(length:--scoplen-border-width) transition-[background-color,border-color,box-shadow] duration-(--duration-state) sm:flex-row sm:items-center",
                    isSelected
                      ? "border-border bg-raised shadow-(--scoplen-shadow-card)"
                      : "border-transparent bg-raised/50 hover:bg-inset/70",
                  )}
                >
                  {isSelected ? <Pick /> : null}
                  <button
                    type="button"
                    data-host=""
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => setSelectedId(host.id)}
                    onKeyDown={(event) => moveSelection(event, index)}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-3 pr-2 pl-4 text-left focus-visible:outline-offset-0"
                  >
                    <HostEgg
                      seed={host.id}
                      size="1.75rem"
                      active={isSelected}
                      attention={missingDefault}
                      blink={blinks[host.id]}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
                          {f.name}
                        </span>
                        {f.favorite ? (
                          <Star
                            aria-label={t("Favorite", "已收藏")}
                            className="size-3.5 fill-primary text-primary"
                          />
                        ) : null}
                        {missingDefault ? (
                          <Badge
                            variant="destructive"
                            className="text-foreground"
                          >
                            {t("No default Login", "无默认登录配置")}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="select-text mt-0.5 mb-0 truncate font-mono text-xs text-muted-foreground">
                        {f.address}:{f.port ?? 22} · {host.id}
                      </p>
                      {groupIds.length > 0 ? (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {groupIds.map((gid) => (
                            <Tag
                              key={gid}
                              className="h-auto min-h-5 max-w-full wrap-anywhere whitespace-normal"
                            >
                              {groupNameMap.get(gid) ?? gid}
                            </Tag>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center justify-end gap-1 pr-2 pb-2 sm:pb-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      onClick={() => onEdit(host)}
                      aria-label={`${t("Edit", "编辑")} ${f.name}`}
                    >
                      {t("Edit", "编辑")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      onClick={() => onDelete(host)}
                      aria-label={`${t("Delete", "删除")} ${f.name}`}
                      className="text-attention hover:bg-attention/10 hover:text-attention"
                    >
                      {t("Delete", "删除")}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {selected ? (
        <aside
          aria-label={t("Host details", "主机详情")}
          className="scoplen-slide-in ui-surface w-full shrink-0 p-5 wrap-anywhere lg:w-88"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <HostEgg
                seed={selected.id}
                size="2.25rem"
                active
                attention={!selected.data.fields.default_profile}
              />
              <div className="min-w-0">
                <h2 className="ui-display m-0 text-lg text-foreground">
                  {selected.data.fields.name}
                </h2>
                <p className="select-text mt-0.5 mb-0 font-mono text-xs text-muted-foreground">
                  {selected.data.fields.address}:
                  {selected.data.fields.port ?? 22}
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label={t("Close details", "关闭详情")}
              onClick={() => setSelectedId(null)}
              className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-inset hover:text-foreground"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>

          <p className="select-text mt-3 mb-0 font-mono text-[0.6875rem] break-all text-muted-foreground">
            {selected.id}
          </p>

          {!selected.data.fields.default_profile ? (
            <Alert variant="destructive" className="mt-4 text-foreground">
              <AlertDescription className="text-xs">
                {t(
                  "No default Login. Add a Login, then edit this Host to select it.",
                  "尚无默认登录配置。请先添加登录配置，再编辑此主机以选择。",
                )}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="mt-5 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="m-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {t("Logins for this Host", "此主机的登录配置")}
              </h3>
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => onCreateLogin(selected.id)}
              >
                <Plus aria-hidden="true" className="size-3.5" />
                {t("Add Login", "添加登录配置")}
              </Button>
            </div>
            {(() => {
              const matching = logins.filter(
                (l) => l.data.fields.host === selected.id,
              );
              if (matching.length === 0) {
                return (
                  <p className="m-0 rounded-md border border-border bg-inset/35 px-3 py-2 text-xs text-muted-foreground">
                    {t(
                      "No loaded Logins point to this Host yet.",
                      "当前列表中暂无指向此主机的登录配置。",
                    )}
                  </p>
                );
              }
              return (
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {matching.map((login) => {
                    const isDefault =
                      selected.data.fields.default_profile === login.id;
                    const route = login.data.fields.route;
                    const routeLabel =
                      route === undefined || route === 0
                        ? t("Direct", "直连")
                        : (routeNameMap.get(String(route)) ?? String(route));
                    return (
                      <li
                        key={login.id}
                        className="rounded-md border border-border bg-inset/35 px-3 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-medium whitespace-break-spaces text-foreground">
                            {login.data.fields.username}
                          </span>
                          {isDefault ? (
                            <Badge variant="primary">
                              {t("Default", "默认")}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-0.5 mb-0 text-muted-foreground">
                          {login.data.fields.name
                            ? `${login.data.fields.name} · `
                            : ""}
                          {t("Route", "路由")}: {routeLabel}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              );
            })()}
          </div>

          {selected.data.fields.notes ? (
            <div className="mt-4">
              <h3 className="m-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {t("Notes", "备注")}
              </h3>
              <p className="select-text mt-1 mb-0 text-xs whitespace-pre-wrap text-foreground">
                {selected.data.fields.notes}
              </p>
            </div>
          ) : null}

          {selected.data.fields.tags &&
          Object.keys(selected.data.fields.tags).length > 0 ? (
            <div className="mt-4">
              <h3 className="m-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {t("Tags", "标签")}
              </h3>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {Object.entries(selected.data.fields.tags).map(([k, v]) => (
                  <Tag
                    key={k}
                    className="h-auto min-h-5 max-w-full whitespace-normal"
                  >
                    {k}: {v}
                  </Tag>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
            <Button
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() => onEdit(selected)}
            >
              <Edit2 aria-hidden="true" className="size-3.5" />
              {t("Edit", "编辑")}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={disabled}
              onClick={() => onDelete(selected)}
            >
              <Trash2 aria-hidden="true" className="size-3.5" />
              {t("Delete", "删除")}
            </Button>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
