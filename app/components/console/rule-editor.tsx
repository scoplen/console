// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef, useState } from "react";
import { ChoiceSelect } from "~/components/scoplen/choice-select";
import { Segmented } from "~/components/scoplen/segmented";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { FieldGroup, FieldLegend, FieldSet, FormField } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { useLocale } from "~/lib/locale";
import type {
  GroupResource,
  PolicyFields,
  SimpleRuleSelector,
  TeamMemberResource,
} from "~/lib/protocol/generated/api";
import type { RuleGenerator } from "~/lib/protocol/rule-generator";
import type { AnyResource, CollectionKind } from "~/lib/protocol/team";

export type { RuleGenerator };

type Selector = SimpleRuleSelector & {
  label: string;
  kind: CollectionKind;
  resource: AnyResource;
};

export function SimpleRuleEditor({
  organization,
  members,
  groups,
  assets,
  shared,
  disabled,
  saving,
  onSave,
  onCancel,
}: {
  organization: string;
  members: TeamMemberResource[];
  groups: GroupResource[];
  assets: Selector[];
  shared: RuleGenerator;
  disabled: boolean;
  saving: boolean;
  onSave: (fields: PolicyFields) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useLocale();
  const [kind, setKind] = useState<"view" | "connect" | "request_access">(
    "view",
  );
  const [subject, setSubject] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [remoteUser, setRemoteUser] = useState("");
  const [source, setSource] = useState("");
  const [generating, setGenerating] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const previewButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!generating && (source || previewFailed))
      previewButton.current?.focus();
  }, [generating, source, previewFailed]);

  const assetNames: Partial<Record<CollectionKind, string>> = {
    hosts: t("Host", "主机"),
    "access-profiles": t("Login", "登录配置"),
    routes: t("Route", "路由"),
    snippets: t("Snippet", "片段"),
    "host-groups": t("Host group", "主机分组"),
  };

  const choices = assets.filter(
    (asset) =>
      kind === "view" ||
      asset.type === 1 ||
      (kind === "connect" && asset.type === 5),
  );

  function changed() {
    setSource("");
    setPreviewFailed(false);
  }

  const selectedAssets = choices.filter((asset) =>
    selected.includes(`${asset.type}:${asset.id}`),
  );

  const missing =
    kind === "view"
      ? selectedAssets.flatMap((asset) => {
          if (!("fields" in asset.resource.data)) return [];
          const fields = asset.resource.data.fields as Record<string, unknown>;
          const references =
            asset.type === 1 && fields.default_profile
              ? [String(fields.default_profile)]
              : asset.type === 2
                ? [
                    String(fields.host),
                    ...(typeof fields.route === "string" ? [fields.route] : []),
                  ]
                : asset.type === 4 && Array.isArray(fields.hops)
                  ? fields.hops.map(String)
                  : [];
          return references.filter(
            (id) => !selectedAssets.some((item) => item.id === id),
          );
        })
      : [];

  async function preview() {
    setGenerating(true);
    setSource("");
    setPreviewFailed(false);
    try {
      const [subjectKind, subjectId] = subject.split(":");
      if (
        !subjectId ||
        selectedAssets.length === 0 ||
        (kind === "request_access" && selectedAssets.length > 64)
      )
        throw new Error("rule_selection_required");
      const principal =
        subjectKind === "membership"
          ? { membership: subjectId }
          : { group: subjectId };
      const rule =
        kind === "view"
          ? { view: selectedAssets.map(({ type, id }) => ({ type, id })) }
          : kind === "request_access"
            ? { request_access: selectedAssets.map((asset) => asset.id) }
            : {
                connect: {
                  hosts: selectedAssets
                    .filter((asset) => asset.type === 1)
                    .map((asset) => asset.id),
                  host_groups: selectedAssets
                    .filter((asset) => asset.type === 5)
                    .map((asset) => asset.id),
                  remote_user: remoteUser,
                },
              };
      setSource(
        await shared.generate({ organization, ...principal, ...rule }),
      );
    } catch {
      setPreviewFailed(true);
    } finally {
      setGenerating(false);
    }
  }

  return (
    <Card className="scoplen-rise">
      <CardHeader>
        <h2 className="ui-display m-0 text-base leading-snug">
          {t("New simple rule", "创建简单访问规则")}
        </h2>
        <Badge variant="outline">Rust / WASM Cedar</Badge>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            if (!source) return;
            void onSave({
              name: String(data.get("name")),
              source,
              enabled: data.has("enabled"),
            });
          }}
        >
          <fieldset
            disabled={disabled || generating}
            className="m-0 min-w-0 border-0 p-0"
          >
            <FieldGroup>
              <FormField label={t("Rule name", "规则名称")}>
                <Input name="name" required maxLength={128} />
              </FormField>

              <ChoiceSelect
                label={t("Who", "适用对象")}
                placeholder={t(
                  "Select a member or group…",
                  "选择成员或成员组…",
                )}
                options={[
                  ...members
                    .filter((member) => member.data.status === "active")
                    .map((member) => ({
                      id: `membership:${member.id}`,
                      label: member.data.username,
                      detail: t("Member", "成员"),
                    })),
                  ...groups
                    .filter((group) => group.data.source === "local")
                    .map((group) => ({
                      id: `group:${group.id}`,
                      label: group.data.name,
                      detail: t("Local group", "本地成员组"),
                    })),
                ]}
                value={subject}
                disabled={disabled || generating}
                onChange={(value) => {
                  setSubject(value);
                  changed();
                }}
              />

              <Segmented<"view" | "connect" | "request_access">
                className="@container min-w-0 [&>div]:flex-col @min-[28rem]:[&>div]:flex-row"
                legend={t("Permission", "权限")}
                value={kind}
                onChange={(next) => {
                  setKind(next);
                  setSelected([]);
                  changed();
                }}
                options={[
                  {
                    value: "view",
                    label: t("View assets", "查看资产"),
                  },
                  {
                    value: "connect",
                    label: t("Connect SSH", "SSH 连接"),
                  },
                  {
                    value: "request_access",
                    label: t("Request temporary access", "申请临时访问"),
                  },
                ]}
              />

              <p className="select-text m-0 text-xs text-muted-foreground">
                {t(
                  "Visibility and connection permission are independent. Create a separate rule for each permission. This console configures desktop access; it does not open SSH sessions.",
                  "可见权限与连接权限彼此独立，请为每种权限分别创建规则。本控制台配置桌面端访问，不会发起 SSH 连接。",
                )}
              </p>

              {kind === "request_access" ? (
                <Alert variant="info">
                  <AlertDescription className="select-text text-xs">
                    {t(
                      "Select 1–64 Hosts. This rule permits requesting access; it grants no visibility, connection or approval permission and does not restrict another applicable permit. The approver reviews the exact remote username in each request.",
                      "请选择 1–64 台主机。此规则仅允许申请访问，不授予可见、连接或审批权限，也不会限制其他适用的许可。审批者会查看每次申请的精确远程用户名。",
                    )}
                  </AlertDescription>
                </Alert>
              ) : null}

              <FieldSet className="min-w-0">
                <FieldLegend>{t("Assets", "资产")}</FieldLegend>
                <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {choices.map((asset) => {
                    const key = `${asset.type}:${asset.id}`;
                    return (
                      <label
                        key={key}
                        className="flex cursor-pointer items-start gap-2.5 rounded-md border-(length:--scoplen-border-width) border-border bg-background/60 px-3 py-2 text-sm hover:bg-inset has-checked:border-primary/50 has-checked:bg-primary/8"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 accent-primary"
                          checked={selected.includes(key)}
                          disabled={
                            kind === "request_access" &&
                            selected.length >= 64 &&
                            !selected.includes(key)
                          }
                          onChange={(event) => {
                            setSelected(
                              event.target.checked
                                ? [...selected, key]
                                : selected.filter((value) => value !== key),
                            );
                            changed();
                          }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-foreground">
                            {asset.label}
                          </span>
                          <small className="block truncate font-mono text-[0.6875rem] text-muted-foreground">
                            {assetNames[asset.kind]} · {asset.id}
                          </small>
                        </span>
                      </label>
                    );
                  })}
                </div>
                {choices.length === 0 ? (
                  <p className="m-0 text-xs text-muted-foreground">
                    {t(
                      "No readable assets are loaded. Load assets before creating a rule.",
                      "尚未加载可读资产。创建规则前，请先加载资产。",
                    )}
                  </p>
                ) : null}
              </FieldSet>

              {kind === "connect" ? (
                <FormField label={t("Exact remote username", "精确远程用户名")}>
                  <Input
                    value={remoteUser}
                    onChange={(event) => {
                      setRemoteUser(event.target.value);
                      changed();
                    }}
                    className="font-mono"
                    required
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                </FormField>
              ) : null}

              {missing.length > 0 ? (
                <Alert variant="destructive" className="text-foreground">
                  <AlertDescription className="select-text">
                    <p className="m-0">
                      {t(
                        "Some selected assets reference dependencies outside this view rule. Those dependencies need their own visibility permission; this editor will not grant it automatically.",
                        "部分所选资产引用了此可见规则之外的依赖对象。这些对象需要单独的可见权限，编辑器不会自动授予。",
                      )}
                    </p>
                    <ul className="mt-2 mb-0 flex flex-col gap-1 pl-4 font-mono text-xs wrap-anywhere">
                      {[...new Set(missing)].map((id) => (
                        <li key={id}>{id}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              ) : null}

              <div>
                <Button
                  variant="secondary"
                  ref={previewButton}
                  busy={generating}
                  onClick={() => void preview()}
                  disabled={
                    disabled ||
                    generating ||
                    !subject ||
                    selectedAssets.length === 0 ||
                    (kind === "request_access" && selectedAssets.length > 64) ||
                    (kind === "connect" && !remoteUser)
                  }
                >
                  {generating
                    ? t("Generating…", "正在生成…")
                    : t("Preview shared rule", "预览共享生成的规则")}
                </Button>
              </div>

              {previewFailed ? (
                <Alert variant="destructive" className="text-foreground" role="alert">
                  <AlertDescription>
                    {t(
                      "The shared rule preview could not be generated. Check the selected subject, assets and exact remote username, then try the preview again. No request was sent.",
                      "无法生成共享规则预览。请检查所选对象、资产及精确远程用户名后，再次预览。尚未发送请求。",
                    )}
                  </AlertDescription>
                </Alert>
              ) : null}

              {source ? (
                <section className="min-w-0 rounded-lg border-(length:--scoplen-border-width) border-border bg-inset/45 p-4">
                  <h3 className="ui-display mt-0 mb-2 text-sm">
                    {t("Generated Cedar policy", "已生成的 Cedar 策略")}
                  </h3>
                  <pre
                    role="region"
                    aria-label={t("Generated Cedar policy", "已生成的 Cedar 策略")}
                    tabIndex={0}
                    className="select-text m-0 overflow-x-auto rounded-md border border-border bg-background p-3 font-mono text-xs leading-relaxed text-foreground"
                  >
                    {source}
                  </pre>
                  <p className="mt-2 mb-0 text-xs text-muted-foreground">
                    {t(
                      "The preview grants no permission. Saving sends this exact source for current server validation.",
                      "预览不会授予权限。保存时将发送此精确源码，由服务器按当前状态验证。",
                    )}
                  </p>
                </section>
              ) : null}

              <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  name="enabled"
                  defaultChecked
                />
                {t("Enabled", "启用")}
              </label>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  busy={saving}
                  disabled={disabled || generating || !source}
                >
                  {saving
                    ? t("Saving…", "正在保存…")
                    : t("Save rule", "保存规则")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={disabled || generating}
                  onClick={onCancel}
                >
                  {t("Cancel", "取消")}
                </Button>
              </div>
            </FieldGroup>
          </fieldset>
        </form>
      </CardContent>
    </Card>
  );
}
