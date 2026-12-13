// SPDX-License-Identifier: Apache-2.0
import { Plus, RefreshCw } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ChoiceSelect } from "~/components/scoplen/choice-select";
import { useConfirmation } from "~/components/scoplen/dialog";
import { EmptyState } from "~/components/scoplen/empty-state";
import { HostEgg } from "~/components/scoplen/host-egg";
import { Tag } from "~/components/scoplen/tag";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { FieldGroup, FieldSet, FormField } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { useLocale } from "~/lib/locale";
import { requestFeedback } from "~/lib/protocol/feedback";
import type {
  InventorySnippetFields,
  InventorySnippetResource,
} from "~/lib/protocol/generated/api";
import { snippetFields } from "~/lib/protocol/snippet-fields";
import { SnippetActions } from "~/lib/protocol/snippets";
import type { TeamApi } from "~/lib/protocol/team";

interface VariableDraft {
  key: string;
  kind: 1 | 2 | 3 | 4;
  choices: string[];
  hasDefault: boolean;
  fallback: string;
}

export interface SnippetHandle {
  hasPending(): boolean;
  hasDraft(): boolean;
  dispose(): void;
}

export function SnippetEditor({
  initial,
  disabled,
  onSave,
  onCancel,
}: {
  initial?: InventorySnippetFields;
  disabled: boolean;
  onSave: (fields: InventorySnippetFields) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useLocale();
  const [name, setName] = useState(initial?.name ?? "");
  const [template, setTemplate] = useState(initial?.template ?? "");
  const [folder, setFolder] = useState(initial?.folder ?? "");
  const [hasFolder, setHasFolder] = useState(initial?.folder !== undefined);
  const [variables, setVariables] = useState<VariableDraft[]>(() =>
    Object.entries(initial?.variables ?? {}).map(([key, spec]) => ({
      key,
      kind: spec.kind,
      choices: spec.kind === 3 ? [...spec.choices] : [],
      hasDefault: "default" in spec,
      fallback: "default" in spec ? spec.default! : "",
    })),
  );
  const [tags, setTags] = useState(() => Object.keys(initial?.tags ?? {}));
  const [invalid, setInvalid] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const focusOnOpen = useRef(true);
  const form = useRef<HTMLFormElement>(null);
  const focusField = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (disabled || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    first.current?.focus();
  }, [disabled]);

  useLayoutEffect(() => {
    if (!focusField.current) return;
    const target = form.current?.elements.namedItem(focusField.current);
    focusField.current = null;
    if (target instanceof HTMLElement) target.focus();
  }, [variables, tags]);

  function variable(index: number, patch: Partial<VariableDraft>) {
    setVariables((current) =>
      current.map((item, position) =>
        position === index ? { ...item, ...patch } : item,
      ),
    );
  }

  return (
    <Card className="scoplen-rise">
      <CardHeader>
        <h2 className="ui-display m-0 text-base leading-snug">
          {initial ? t("Edit Snippet", "编辑片段") : t("New Snippet", "新建片段")}
        </h2>
      </CardHeader>
      <CardContent>
        <form
          ref={form}
          onSubmit={(event) => {
            event.preventDefault();
            setInvalid(false);
            try {
              if (
                new Set(variables.map((item) => item.key)).size !==
                  variables.length ||
                new Set(tags).size !== tags.length
              )
                throw new Error("Repeated name.");
              const fields = snippetFields({
                name,
                template,
                ...(hasFolder ? { folder } : {}),
                ...(initial?.variables !== undefined || variables.length
                  ? {
                      variables: Object.fromEntries(
                        variables.map((item) => [
                          item.key,
                          {
                            kind: item.kind,
                            ...(item.kind === 3
                              ? { choices: item.choices }
                              : {}),
                            ...(item.kind !== 4 && item.hasDefault
                              ? { default: item.fallback }
                              : {}),
                          },
                        ]),
                      ),
                    }
                  : {}),
                ...(initial?.tags !== undefined || tags.length
                  ? {
                      tags: Object.fromEntries(tags.map((tag) => [tag, true])),
                    }
                  : {}),
              });
              void onSave(fields);
            } catch {
              setInvalid(true);
            }
          }}
        >
          <fieldset disabled={disabled} className="m-0 min-w-0 border-0 p-0">
            <FieldGroup>
              <FormField label={t("Name", "名称")}>
                <Input
                  ref={first}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </FormField>
              <FormField
                label={t("Template", "模板")}
                hint={t(
                  "Define placeholders such as {{name}}. Saving never runs this template.",
                  "可使用 {{name}} 等占位符。保存不会执行模板。",
                )}
              >
                <Textarea
                  className="font-mono text-xs"
                  rows={7}
                  spellCheck={false}
                  value={template}
                  onChange={(event) => setTemplate(event.target.value)}
                />
              </FormField>

              <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={hasFolder}
                  onChange={(event) => setHasFolder(event.target.checked)}
                />
                {t("Set folder", "设置文件夹")}
              </label>

              {hasFolder ? (
                <FormField label={t("Folder", "文件夹")}>
                  <Input
                    value={folder}
                    onChange={(event) => setFolder(event.target.value)}
                  />
                </FormField>
              ) : null}

              <section
                className="flex flex-col gap-3 rounded-lg border-(length:--scoplen-border-width) border-border bg-inset/30 p-4"
                aria-label={t("Variable definitions", "变量定义")}
              >
                <div>
                  <h3 className="ui-display m-0 text-sm">
                    {t("Variables", "变量")}
                  </h3>
                  <p className="mt-1 mb-0 text-xs text-muted-foreground">
                    {t(
                      "These are definitions, not values for a session. Secret variables never have defaults.",
                      "这里仅定义变量，不填写会话中的值。秘密变量没有默认值。",
                    )}
                  </p>
                </div>

                {variables.map((item, index) => (
                  <FieldSet
                    key={index}
                    className="min-w-0 rounded-md border-(length:--scoplen-border-width) border-border bg-raised p-4"
                  >
                    <legend className="px-1 font-mono text-xs font-medium text-primary">
                      {t("Variable", "变量")} {index + 1}
                    </legend>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField label={t("Variable name", "变量名称")}>
                        <Input
                          name={`variable-${index}`}
                          value={item.key}
                          onChange={(event) =>
                            variable(index, { key: event.target.value })
                          }
                        />
                      </FormField>
                      <ChoiceSelect
                        label={t("Type", "类型")}
                        placeholder={t("Choose type", "选择类型")}
                        value={String(item.kind)}
                        disabled={disabled}
                        options={[
                          { id: "1", label: t("Text", "文本") },
                          { id: "2", label: t("Integer", "整数") },
                          { id: "3", label: t("Choice", "选项") },
                          { id: "4", label: t("Secret", "秘密") },
                        ]}
                        onChange={(kind) =>
                          variable(index, {
                            kind: Number(kind) as VariableDraft["kind"],
                            ...(kind === "4"
                              ? { hasDefault: false, fallback: "" }
                              : {}),
                            ...(kind === "3" && !item.choices.length
                              ? { choices: [""] }
                              : {}),
                          })
                        }
                      />
                    </div>

                    {item.kind === 3 ? (
                      <div className="flex flex-col gap-2">
                        {item.choices.map((choice, position) => (
                          <div
                            className="flex items-end gap-2"
                            key={position}
                          >
                            <FormField
                              label={`${t("Choice", "选项")} ${position + 1}`}
                              className="min-w-0 flex-1"
                            >
                              <Textarea
                                name={`choice-${index}-${position}`}
                                rows={1}
                                value={choice}
                                onChange={(event) =>
                                  variable(index, {
                                    choices: item.choices.map((current, at) =>
                                      at === position
                                        ? event.target.value
                                        : current,
                                    ),
                                  })
                                }
                              />
                            </FormField>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`${t("Remove choice", "移除选项")} ${position + 1}`}
                              onClick={() => {
                                focusField.current = `add-choice-${index}`;
                                variable(index, {
                                  choices: item.choices.filter(
                                    (_, at) => at !== position,
                                  ),
                                });
                              }}
                            >
                              {t("Remove", "移除")}
                            </Button>
                          </div>
                        ))}
                        <div>
                          <Button
                            variant="secondary"
                            size="sm"
                            name={`add-choice-${index}`}
                            disabled={item.choices.length >= 4096}
                            onClick={() => {
                              focusField.current = `choice-${index}-${item.choices.length}`;
                              variable(index, {
                                choices: [...item.choices, ""],
                              });
                            }}
                          >
                            {t("Add choice", "添加选项")}
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {item.kind !== 4 ? (
                      <div className="flex flex-col gap-2">
                        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-foreground">
                          <input
                            type="checkbox"
                            className="size-4 accent-primary"
                            checked={item.hasDefault}
                            onChange={(event) =>
                              variable(index, {
                                hasDefault: event.target.checked,
                              })
                            }
                          />
                          {t("Set default", "设置默认值")}
                        </label>
                        {item.hasDefault ? (
                          <FormField
                            label={t("Default", "默认值")}
                            hint={
                              item.kind === 2
                                ? t(
                                    "A signed 64-bit decimal integer, without a leading + or zeros.",
                                    "有符号 64 位十进制整数，不含前导加号或多余零。",
                                  )
                                : item.kind === 3
                                  ? t(
                                      "Must match one of the choices exactly.",
                                      "必须与某个选项完全一致。",
                                    )
                                  : undefined
                            }
                          >
                            <Textarea
                              rows={1}
                              value={item.fallback}
                              onChange={(event) =>
                                variable(index, {
                                  fallback: event.target.value,
                                })
                              }
                            />
                          </FormField>
                        ) : null}
                      </div>
                    ) : null}

                    <div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          focusField.current = "add-variable";
                          setVariables((current) =>
                            current.filter((_, at) => at !== index),
                          );
                        }}
                      >
                        {t("Remove variable", "移除变量")}
                      </Button>
                    </div>
                  </FieldSet>
                ))}

                <div>
                  <Button
                    variant="secondary"
                    size="sm"
                    name="add-variable"
                    disabled={variables.length >= 4096}
                    onClick={() => {
                      focusField.current = `variable-${variables.length}`;
                      setVariables((current) => [
                        ...current,
                        {
                          key: "",
                          kind: 1,
                          choices: [],
                          hasDefault: false,
                          fallback: "",
                        },
                      ]);
                    }}
                  >
                    {t("Add variable", "添加变量")}
                  </Button>
                </div>
              </section>

              <section
                aria-label={t("Tags", "标签")}
                className="flex flex-col gap-2"
              >
                <h3 className="ui-display m-0 text-sm">{t("Tags", "标签")}</h3>
                {tags.map((tag, index) => (
                  <div className="flex items-end gap-2" key={index}>
                    <FormField
                      label={`${t("Tag", "标签")} ${index + 1}`}
                      className="min-w-0 flex-1"
                    >
                      <Input
                        name={`tag-${index}`}
                        value={tag}
                        onChange={(event) =>
                          setTags((current) =>
                            current.map((item, at) =>
                              at === index ? event.target.value : item,
                            ),
                          )
                        }
                      />
                    </FormField>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`${t("Remove tag", "移除标签")} ${index + 1}`}
                      onClick={() => {
                        focusField.current = "add-tag";
                        setTags((current) =>
                          current.filter((_, at) => at !== index),
                        );
                      }}
                    >
                      {t("Remove", "移除")}
                    </Button>
                  </div>
                ))}
                <div>
                  <Button
                    variant="secondary"
                    size="sm"
                    name="add-tag"
                    disabled={tags.length >= 4096}
                    onClick={() => {
                      focusField.current = `tag-${tags.length}`;
                      setTags((current) => [...current, ""]);
                    }}
                  >
                    {t("Add tag", "添加标签")}
                  </Button>
                </div>
              </section>

              <p className="m-0 text-xs text-muted-foreground">
                {t(
                  "Use NFC text, at most 16 KiB per value. Variable and tag names must be distinct; Choice needs 1–4096 distinct options.",
                  "请使用 NFC 文本，每个值最多 16 KiB。变量名及标签名不能重复；选项变量需要 1–4096 个不重复的选项。",
                )}
              </p>

              {invalid ? (
                <Alert variant="destructive" role="alert">
                  <AlertDescription>
                    {t(
                      "Check the text limits, unique names, variable types, choices and defaults. Nothing was sent.",
                      "请检查文本长度、名称是否重复、变量类型、选项及默认值。尚未发送请求。",
                    )}
                  </AlertDescription>
                </Alert>
              ) : null}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button variant="secondary" disabled={disabled} onClick={onCancel}>
                  {t("Cancel", "取消")}
                </Button>
                <Button type="submit" variant="primary" disabled={disabled}>
                  {t("Save Snippet", "保存片段")}
                </Button>
              </div>
            </FieldGroup>
          </fieldset>
        </form>
      </CardContent>
    </Card>
  );
}

export function SnippetDefinition({
  fields,
  heading,
}: {
  fields: InventorySnippetFields;
  heading?: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useLocale();
  const kinds = {
    1: t("Text", "文本"),
    2: t("Integer", "整数"),
    3: t("Choice", "选项"),
    4: t("Secret", "秘密"),
  };
  return (
    <section className="flex min-w-0 flex-col gap-3 wrap-anywhere">
      <h2 ref={heading} tabIndex={-1} className="ui-display m-0 text-base">
        {fields.name || t("Unnamed Snippet", "未命名片段")}
      </h2>
      <pre
        role="region"
        aria-label={t("Template", "模板")}
        tabIndex={0}
        className="select-text m-0 overflow-x-auto rounded-md border border-border bg-inset/55 p-3 font-mono text-xs leading-relaxed text-foreground"
      >
        {fields.template}
      </pre>
      {fields.folder !== undefined ? (
        <p className="m-0 text-xs text-muted-foreground">
          {t("Folder", "文件夹")}:{" "}
          <span className="font-mono text-foreground">{fields.folder}</span>
        </p>
      ) : null}
      {Object.keys(fields.tags ?? {}).length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {Object.keys(fields.tags!).map((tag) => (
            <Tag
              key={tag}
              className="h-auto min-h-5 max-w-full whitespace-pre-wrap"
            >
              {tag}
            </Tag>
          ))}
        </div>
      ) : null}
      {Object.keys(fields.variables ?? {}).length > 0 ? (
        <dl className="m-0 grid gap-2 sm:grid-cols-2">
          {Object.entries(fields.variables ?? {}).map(([key, spec]) => (
            <div
              key={key}
              className="rounded-md border border-border bg-inset/35 px-3 py-2 text-xs"
            >
              <dt className="font-mono font-medium text-foreground">{key}</dt>
              <dd className="m-0 mt-1 text-muted-foreground">
                <span>{kinds[spec.kind]}</span>
                {spec.kind === 3 ? (
                  <ul className="mt-1 mb-0 pl-4">
                    {spec.choices.map((choice) => (
                      <li key={choice}>{choice}</li>
                    ))}
                  </ul>
                ) : null}
                {"default" in spec ? (
                  <p className="select-text mt-1 mb-0">
                    {t("Default", "默认值")}:{" "}
                    <span className="font-mono text-foreground">
                      {spec.default}
                    </span>
                  </p>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

export function SnippetDetail({ item }: { item: InventorySnippetResource }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, [item]);
  return (
    <Card className="scoplen-rise">
      <CardContent className="flex flex-col gap-3">
        <SnippetDefinition fields={item.data.fields} heading={heading} />
        <p className="select-text m-0 font-mono text-xs wrap-anywhere text-muted-foreground">
          {item.id}
        </p>
      </CardContent>
    </Card>
  );
}

export function SnippetPanel({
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
  handle: RefObject<SnippetHandle | null>;
  onBusy: (busy: boolean) => void;
}) {
  const { t } = useLocale();
  const { confirm, dialog } = useConfirmation();
  const workflow = useRef<SnippetActions | null>(null);
  const generation = useRef(0);
  const running = useRef(false);
  const draftOpen = useRef(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const returnFocus = useRef(false);
  const [items, setItems] = useState<InventorySnippetResource[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ original?: InventorySnippetResource }>();
  const [detail, setDetail] = useState<InventorySnippetResource>();
  const [busy, setBusy] = useState(true);
  const [failure, setFailure] = useState<unknown>();
  const [notice, setNotice] = useState("");
  const [, render] = useState(0);
  const [now, setNow] = useState(Date.now());
  const pending = workflow.current?.pending;
  const reviewRequired = workflow.current?.reviewRequired ?? false;
  const blocked = disabled || busy;
  const editable = !blocked && !pending && !reviewRequired;

  useLayoutEffect(() => {
    if (blocked || !returnFocus.current) return;
    returnFocus.current = false;
    if (failure !== undefined || notice) feedback.current?.focus();
    else if (reviewRequired || pending) refreshButton.current?.focus();
    else if (!draft && !detail) createButton.current?.focus();
  });

  async function read(actions: SnippetActions, epoch: number, cursor?: string) {
    const page = cursor ? await actions.list(cursor) : await actions.review();
    if (generation.current !== epoch) return;
    setItems((current) => (cursor ? [...current, ...page.items] : page.items));
    setNext(page.next_cursor);
  }

  useEffect(() => {
    const actions = new SnippetActions(teamApi, organization, account);
    const epoch = ++generation.current;
    workflow.current = actions;
    returnFocus.current = false;
    handle.current = {
      hasPending: () => Boolean(actions.pending),
      hasDraft: () => draftOpen.current,
      dispose: () => {
        actions.dispose();
        generation.current++;
      },
    };
    running.current = true;
    setBusy(true);
    onBusy(true);
    setItems([]);
    setNext(null);
    setDraft(undefined);
    setDetail(undefined);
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
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      window.clearInterval(timer);
      actions.dispose();
      generation.current++;
      handle.current = null;
      draftOpen.current = false;
      onBusy(false);
    };
  }, [teamApi, organization, account, handle, onBusy]);

  async function run(
    action: (actions: SnippetActions, epoch: number) => Promise<void>,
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
      await action(actions, epoch);
    } catch (error) {
      if (generation.current === epoch) {
        setFailure(error);
        if (actions.reviewRequired) {
          setDraft(undefined);
          draftOpen.current = false;
          setDetail(undefined);
        }
      }
    } finally {
      if (generation.current === epoch) {
        running.current = false;
        returnFocus.current = true;
        setBusy(false);
        onBusy(false);
        render((value) => value + 1);
      }
    }
  }

  async function closeDraft() {
    const epoch = generation.current;
    if (
      !(await confirm(
        t(
          "Discard this unsaved Snippet draft?",
          "要放弃尚未保存的片段草稿吗？",
        ),
      )) || epoch !== generation.current
    )
      return;
    returnFocus.current = true;
    setDraft(undefined);
    draftOpen.current = false;
  }

  return (
    <section className="flex flex-col gap-4" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="select-text m-0 max-w-2xl text-sm text-muted-foreground">
          {t(
            "Manage shared templates and their variable definitions. Execution and session values stay in the desktop app. Each read and change uses current team permissions.",
            "管理团队共享模板及变量定义。执行及会话变量值仅在桌面端处理。每次读取及修改均检查当前团队权限。",
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            ref={refreshButton}
            variant="secondary"
            size="sm"
            disabled={blocked || (Boolean(draft) && !pending)}
            onClick={() =>
              void run(async (actions, epoch) => {
                setItems([]);
                setDetail(undefined);
                setNext(null);
                await read(actions, epoch);
              })
            }
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            {t("Refresh and review", "刷新并审阅")}
          </Button>
          <Button
            ref={createButton}
            variant="primary"
            size="sm"
            disabled={!editable || Boolean(draft)}
            onClick={() => {
              setFailure(undefined);
              setNotice("");
              setDraft({});
              draftOpen.current = true;
              setDetail(undefined);
            }}
          >
            <Plus aria-hidden="true" className="size-3.5" />
            {t("Create Snippet", "创建片段")}
          </Button>
        </div>
      </div>

      {failure !== undefined ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription className="select-text">
            <p ref={feedback} tabIndex={-1} className="m-0">
              {requestFeedback(failure, t)}
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      {notice ? (
        <Alert variant="info" role="status">
          <AlertDescription className="select-text">
            <p ref={failure === undefined ? feedback : undefined} tabIndex={-1} className="m-0">
              {notice}
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      {reviewRequired ? (
        <Alert variant="info" role="status">
          <AlertDescription className="select-text">
            {t(
              "The change is unconfirmed or its version is stale. Refresh and review current Snippets before another edit. Current state does not prove the earlier outcome.",
              "修改尚未确认或版本已过期。再次编辑前请刷新并审阅当前片段。当前状态不能证明此前的结果。",
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      {pending ? (
        <Alert variant="destructive">
          <h2 className="m-0 text-sm font-semibold leading-snug">
            {t("Original Snippet operation retained", "已保留原片段操作")}
          </h2>
          <AlertDescription className="select-text flex flex-col gap-3">
            <p className="m-0">
              {t(
                "Creation may have completed. Confirm only this original operation in this login session, within 24 hours. Refreshing the list does not confirm it; a later refusal does not prove it failed.",
                "创建可能已经完成。可在此登录会话内的 24 小时内确认同一原操作。刷新列表不能确认它，后续拒绝也不能证明此前失败。",
              )}
            </p>
            <p className="m-0 font-mono text-xs wrap-anywhere">{pending.body.id}</p>
            <SnippetDefinition fields={pending.body.data.fields} />
            {now >= pending.deadline ? (
              <p className="m-0 font-medium">
                {t(
                  "The original confirmation period has ended. Review current Snippets before creating again.",
                  "原操作确认期限已结束。再次创建前请审阅当前片段。",
                )}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={blocked || now >= pending.deadline}
                onClick={() =>
                  void run(async (actions, epoch) => {
                    await actions.confirm();
                    if (generation.current !== epoch) return;
                    setDraft(undefined);
                    draftOpen.current = false;
                    setNotice(
                      t(
                        "Original Snippet creation confirmed.",
                        "原片段创建已确认。",
                      ),
                    );
                    await read(actions, epoch);
                  })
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
                      await confirm(
                        t(
                          "Discard the original confirmation data? Creation may already have completed. Refresh and review before creating again.",
                          "要丢弃原操作确认数据吗？创建可能已经完成。再次创建前请刷新并审阅。",
                        ),
                      )
                    ) {
                      if (epoch !== generation.current || workflow.current?.pending !== pending) return;
                      workflow.current.discard();
                      returnFocus.current = true;
                      setFailure(undefined);
                      setDraft(undefined);
                      draftOpen.current = false;
                      render((value) => value + 1);
                    }
                  })()
                }
              >
                {t("Discard confirmation data", "丢弃确认数据")}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {draft && !pending ? (
        <SnippetEditor
          key={draft.original?.etag ?? "new"}
          initial={draft.original?.data.fields}
          disabled={!editable}
          onCancel={() => void closeDraft()}
          onSave={async (fields) => {
            await run(async (actions, epoch) => {
              if (draft.original) await actions.replace(draft.original, fields);
              else await actions.create(fields);
              if (generation.current !== epoch) return;
              setDraft(undefined);
              draftOpen.current = false;
              setNotice(t("Snippet saved.", "片段已保存。"));
              await read(actions, epoch);
            });
          }}
        />
      ) : null}

      {detail && (!draft || pending) ? <SnippetDetail item={detail} /> : null}

      {!draft || pending ? (
        <div className="flex flex-col gap-2">
          {items.map((item) => (
            <article
              key={item.id}
              className="ui-surface flex flex-wrap items-center justify-between gap-4 px-4 py-3"
            >
              <div className="flex min-w-0 basis-full items-center gap-3 sm:flex-1">
                <HostEgg seed={item.id} size="1.5rem" active={detail?.id === item.id} />
                <div className="min-w-0">
                  <h2 className="m-0 truncate text-sm font-medium text-foreground">
                    {item.data.fields.name ||
                      t("Unnamed Snippet", "未命名片段")}
                  </h2>
                  <p className="mt-0.5 mb-0 text-xs wrap-anywhere text-muted-foreground">
                    {Object.keys(item.data.fields.variables ?? {}).length}{" "}
                    {t("variables", "个变量")}
                    {item.data.fields.folder !== undefined
                      ? ` · ${item.data.fields.folder}`
                      : ""}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={blocked}
                  onClick={() =>
                    void run(async (actions, epoch) => {
                      setDetail(undefined);
                      const current = await actions.read(item.id);
                      if (generation.current === epoch) setDetail(current);
                    })
                  }
                >
                  {t("View", "查看")}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!editable}
                  onClick={() =>
                    void run(async (actions, epoch) => {
                      const current = await actions.read(item.id);
                      if (generation.current === epoch) {
                        setDraft({ original: current });
                        draftOpen.current = true;
                        setDetail(undefined);
                      }
                    })
                  }
                >
                  {t("Edit", "编辑")}
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={!editable}
                  onClick={() =>
                    void (async () => {
                      const epoch = generation.current;
                      if (
                        !(await confirm(
                          t(
                            "Delete this Snippet? An unconfirmed result requires refresh and review; deletion is never replayed automatically.",
                            "要删除此片段吗？未确认的结果需要刷新并审阅，不会自动重试删除。",
                          ),
                        )) || epoch !== generation.current
                      )
                        return;
                      await run(async (actions, epoch) => {
                        await actions.remove(item);
                        if (generation.current !== epoch) return;
                        setDetail(undefined);
                        setNotice(
                          t("Snippet deletion confirmed.", "片段删除已确认。"),
                        );
                        await read(actions, epoch);
                      });
                    })()
                  }
                >
                  {t("Delete", "删除")}
                </Button>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      {!busy && items.length === 0 && (!draft || pending) ? (
        <EmptyState>
          <p className="m-0 max-w-sm">
            {t(
              "No Snippets in the loaded view. Create a template when permitted, or refresh your current view.",
              "当前列表中没有片段。拥有权限时可创建模板，或刷新当前列表。",
            )}
          </p>
        </EmptyState>
      ) : null}

      {next && (!draft || pending) ? (
        <div>
          <Button
            variant="secondary"
            disabled={blocked}
            onClick={() =>
              void run((actions, epoch) => read(actions, epoch, next))
            }
          >
            {t("Load more", "加载更多")}
          </Button>
        </div>
      ) : null}

      {busy ? (
        <p className="m-0 text-xs text-muted-foreground" role="status">
          {t("Waiting for the deployment…", "正在等待部署响应…")}
        </p>
      ) : null}

      {dialog}
    </section>
  );
}
