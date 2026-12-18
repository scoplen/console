// SPDX-License-Identifier: Apache-2.0
import {
  FileUp,
  Menu,
  Plus,
  RefreshCw,
  ShieldPlus,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChoiceSelect } from "~/components/scoplen/choice-select";
import { useConfirmation } from "~/components/scoplen/dialog";
import { EmptyState } from "~/components/scoplen/empty-state";
import { HostEgg } from "~/components/scoplen/host-egg";
import { Pick } from "~/components/scoplen/pick";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { FieldGroup, FormField } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { useLocale } from "~/lib/locale";
import { requestFeedback } from "~/lib/protocol/feedback";
import type {
  AccountProfile,
  GroupResource,
  OrganizationResource,
  TeamInvitationResource,
  TeamMemberResource,
  TeamRole,
} from "~/lib/protocol/generated/api";
import type {
  InventoryCsvParser,
} from "~/lib/protocol/inventory-import";
import type { InventoryOpenSshParser } from "~/lib/protocol/inventory-openssh";
import type { InvitationCrypto, JoinTarget } from "~/lib/protocol/invitation";
import type { RuleGenerator } from "~/lib/protocol/rule-generator";
import {
  operationId,
  RequestFailure,
  type AnyFields,
  type AnyResource,
  type CollectionKind,
  type ResourcesByKind,
  type TeamApi,
} from "~/lib/protocol/team";
import { cn } from "~/lib/utils";
import { AccessRequestPanel } from "./access-requests-panel";
import { AuditPanel } from "./audit-panel";
import { ConsoleHeader } from "./console-header";
import { GrantPanel } from "./grants-panel";
import { HostsWorkspace } from "./hosts-workspace";
import {
  InventoryImportPanel,
  type InventoryImportHandle,
} from "./inventory-import-panel";
import { InvitationPanel, type InvitationHandle } from "./invitations-panel";
import {
  IssuerDraftPanel,
  type IssuerDraftHandle,
} from "./issuer-draft-panel";
import { MemberLinkPanel } from "./member-link-panel";
import { ResourceEditor, RoleOptions } from "./resource-editor";
import { SimpleRuleEditor } from "./rule-editor";
import { SnippetPanel, type SnippetHandle } from "./snippets-panel";
import { useSshAccessNotice } from "./ssh-access-notice";
import { TeamSetupChecklist, type SetupStep } from "./team-setup-checklist";

type Section =
  | CollectionKind
  | "members"
  | "invitations"
  | "grants"
  | "requests"
  | "audit"
  | "settings"
  | "join";

type Catalog = { [K in CollectionKind]: ResourcesByKind[K][] };

const emptyCatalog = (): Catalog => ({
  hosts: [],
  "access-profiles": [],
  routes: [],
  "host-groups": [],
  snippets: [],
  groups: [],
  policies: [],
});

const kinds: CollectionKind[] = [
  "hosts",
  "host-groups",
  "access-profiles",
  "routes",
  "snippets",
  "groups",
  "policies",
];

interface PendingReceipt {
  label: string;
  id: string;
  deadline: number;
  api: TeamApi;
  generation: number | undefined;
  run: () => Promise<void>;
  onDiscard?: () => void;
}

function resourceName(item: AnyResource): string {
  if ("fields" in item.data) {
    const fields = item.data.fields as { name?: string; username?: string };
    return fields.name ?? fields.username ?? item.id;
  }
  return String(item.data.name);
}

const navGroups: { titleEn: string; titleZh: string; items: Section[] }[] = [
  {
    titleEn: "Inventory",
    titleZh: "资产与配置",
    items: ["hosts", "host-groups", "access-profiles", "routes", "snippets"],
  },
  {
    titleEn: "Access & Policy",
    titleZh: "访问与策略",
    items: ["policies", "grants", "requests", "groups"],
  },
  {
    titleEn: "Organization",
    titleZh: "组织管理",
    items: ["members", "invitations", "audit", "settings"],
  },
];

export function TeamWorkspace({
  api,
  username,
  shared,
  initialTarget,
  session,
  onLock,
  onSignOut,
}: {
  api: TeamApi;
  username: string;
  shared: {
    invitations: InvitationCrypto;
    rules: RuleGenerator;
    csv: InventoryCsvParser;
    openssh: InventoryOpenSshParser;
  };
  initialTarget?: JoinTarget;
  session: {
    busy: boolean;
    blocked: boolean;
    retryBlocked?: boolean;
    message: string;
    expired: boolean;
  };
  onLock: () => void;
  onSignOut: () => Promise<void>;
}) {
  const { t, language } = useLocale();
  const { confirm, dialog } = useConfirmation();
  const sshAccess = useSshAccessNotice();
  const memberRevocation = t(
    "The team withdraws this member’s Grants, stops issuing certificates to them and adds their unexpired certificates to its key revocation list (KRL).",
    "团队将撤回此成员的授权，停止向其签发证书，并将其未到期的证书加入团队密钥撤销列表（KRL）。",
  );
  const restoreLimits = t(
    "Reactivation or rejoining does not restore withdrawn Grants or revoked certificates.",
    "重新启用或重新加入团队都不会恢复已撤回的授权或已撤销的证书。",
  );
  const [profile, setProfile] = useState<AccountProfile | undefined>(undefined);
  const [teams, setTeams] = useState<OrganizationResource[]>([]);
  const [teamNext, setTeamNext] = useState<string | null>(null);
  const [team, setTeam] = useState<OrganizationResource | undefined>(undefined);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [section, setSection] = useState<Section>(
    initialTarget ? "join" : "hosts",
  );
  const [catalog, setCatalog] = useState<Catalog>(emptyCatalog);
  const [next, setNext] = useState<string | null>(null);
  const [members, setMembers] = useState<TeamMemberResource[]>([]);
  const membersLogin = useRef<number | undefined>(undefined);
  const [invitations, setInvitations] = useState<TeamInvitationResource[]>([]);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState<unknown>(undefined);
  const [editor, setEditor] = useState<
    {
      kind: CollectionKind;
      original?: AnyResource;
      simple?: boolean;
      loginHost?: ResourcesByKind["hosts"];
    } | undefined
  >(undefined);
  const [memberEdit, setMemberEdit] = useState<TeamMemberResource | undefined>(
    undefined,
  );
  const [memberRoles, setMemberRoles] = useState<TeamRole[]>([]);
  const [memberStatus, setMemberStatus] = useState<"active" | "suspended">(
    "active",
  );
  const [createTeam, setCreateTeam] = useState(false);
  const [inviteForm, setInviteForm] = useState(false);
  const [csvImport, setCsvImport] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [snippetBusy, setSnippetBusy] = useState(false);
  const [grantBusy, setGrantBusy] = useState(false);
  const [requestBusy, setRequestBusy] = useState(false);
  const [issuerBusy, setIssuerBusy] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [reviewedSettingsTeam, setReviewedSettingsTeam] = useState<{
    id: string;
    login: number | undefined;
  }>();
  const [hiddenSetup, setHiddenSetup] = useState<Record<string, SetupStep[]>>({});
  const [importReviewRequired, setImportReviewRequired] = useState(false);
  const [resourceReview, setResourceReview] = useState<string>();
  const [pendingVersion, setPendingVersion] = useState(0);
  const [dependencyWarning, setDependencyWarning] = useState(false);
  const [dependencyNext, setDependencyNext] = useState<
    Partial<Record<CollectionKind | "members", string>>
  >({});

  const invitationHandle = useRef<InvitationHandle | null>(null);
  const importHandle = useRef<InventoryImportHandle | null>(null);
  const snippetHandle = useRef<SnippetHandle | null>(null);
  const grantHandle = useRef<{ hasLocalWork(): boolean } | null>(null);
  const requestHandle = useRef<{ hasPending(): boolean } | null>(null);
  const issuerHandle = useRef<IssuerDraftHandle | null>(null);
  const linkHandle = useRef<{ hasLocalWork(): boolean } | null>(null);
  const pending = useRef<PendingReceipt | undefined>(undefined);
  const mounted = useRef(true);
  const running = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const signOutFeedback = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    if (session.message && !session.busy) signOutFeedback.current?.focus();
  }, [session.message, session.busy]);

  const disabled =
    busy ||
    importBusy ||
    snippetBusy ||
    grantBusy ||
    requestBusy ||
    issuerBusy ||
    linkBusy ||
    session.busy ||
    session.blocked;

  const labels: Record<Section, string> = {
    hosts: t("Hosts", "主机"),
    "host-groups": t("Host groups", "主机分组"),
    "access-profiles": t("Logins", "登录配置"),
    routes: t("Routes", "路由"),
    snippets: t("Snippets", "片段"),
    groups: t("Member groups", "成员组"),
    policies: t("Access rules", "访问规则"),
    members: t("Members", "成员"),
    invitations: t("Invitations", "邀请"),
    audit: t("Audit", "审计"),
    grants: t("Host Grants", "主机连接授权"),
    requests: t("Requests", "访问申请"),
    settings: t("Team settings", "团队设置"),
    join: t("Join a team", "加入团队"),
  };

  const roleNames: Record<string, string> = {
    administrator: t("Administrator", "管理员"),
    approver: t("Approver", "审批者"),
    member: t("Member", "成员"),
    owner: t("Owner", "所有者"),
    security_auditor: t("Security auditor", "安全审计员"),
  };

  const statusNames: Record<string, string> = {
    active: t("Active", "有效"),
    suspended: t("Suspended", "已停用"),
    removed: t("Removed", "已移除"),
    pending: t("Pending", "待接受"),
    accepted: t("Accepted", "已接受"),
    revoked: t("Revoked", "已撤销"),
    expired: t("Expired", "已过期"),
    locked: t("Locked", "已锁定"),
  };

  const displayRoles = (roles: string[]) =>
    roles
      .map((role) => roleNames[role] ?? role)
      .join(language === "zh" ? "、" : ", ");

  useEffect(() => {
    if (editor || memberEdit || createTeam || inviteForm)
      heading.current?.focus();
  }, [editor, memberEdit, createTeam, inviteForm]);

  useEffect(() => {
    if (pendingVersion && !pending.current) heading.current?.focus();
  }, [pendingVersion]);

  useEffect(() => {
    mounted.current = true;
    void (async () => {
      try {
        const account = await api.profile();
        const page = await api.organizations();
        if (!mounted.current) return;
        setProfile(account);
        setTeams(page.items);
        setTeamNext(page.next_cursor);
      } catch (error) {
        if (mounted.current) setFailure(error);
      } finally {
        if (mounted.current) setBusy(false);
      }
    })();
    return () => {
      mounted.current = false;
      invitationHandle.current?.dispose();
      importHandle.current?.dispose();
      snippetHandle.current?.dispose();
    };
  }, [api]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (
        pending.current ||
        importHandle.current?.hasPending() ||
        snippetHandle.current?.hasPending() ||
        snippetHandle.current?.hasDraft() ||
        grantHandle.current?.hasLocalWork() ||
        requestHandle.current?.hasPending() ||
        issuerHandle.current?.hasLocalWork() ||
        linkHandle.current?.hasLocalWork()
      ) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  async function run(action: () => Promise<void>, success = "") {
    if (running.current || session.blocked || session.busy) return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    setNotice("");
    try {
      await action();
      if (mounted.current && success) setNotice(success);
    } catch (error) {
      if (mounted.current) setFailure(error);
    } finally {
      running.current = false;
      if (mounted.current) {
        setBusy(false);
        heading.current?.focus();
      }
    }
  }

  async function guardLeave(): Promise<boolean> {
    if (
      requestHandle.current?.hasPending() &&
      !(await confirm(
        t(
          "Leave Requests? The action may have completed. Leaving clears its confirmation data. Review the latest requests before taking another action.",
          "要离开访问申请吗？操作可能已完成，离开后将丢失原操作的确认数据。再次操作前请查看最新申请。",
        ),
      ))
    )
      return false;
    if (
      grantHandle.current?.hasLocalWork() &&
      !(await confirm(
        t(
          "Leave Host Grants? This clears the draft and any confirmation data. Creation may have completed. Review current Grants before creating a replacement.",
          "要离开主机连接授权吗？草稿和原创建操作的确认数据将丢失。创建可能已经完成，请先查看当前授权，再创建替代授权。",
        ),
      ))
    )
      return false;
    if (
      linkHandle.current?.hasLocalWork() &&
      !(await confirm(
        t(
          "Leave identity linking? This tab will lose the verification and any unresolved original confirmation.",
          "要离开身份关联吗？此标签页将丢失验证及尚未核实的原确认请求。",
        ),
      ))
    )
      return false;
    if (
      issuerHandle.current?.hasLocalWork() &&
      !(await confirm(
        t(
          "Leave these issuer settings? This tab will lose unsaved input, original confirmation data and any pending sign-in test result.",
          "要离开签发方设置吗？此标签页将丢失未保存的输入、原操作确认数据和待完成的登录测试结果。",
        ),
      ))
    )
      return false;
    if (
      (snippetHandle.current?.hasPending() ||
        snippetHandle.current?.hasDraft()) &&
      !(await confirm(
        t(
          "Leaving clears this Snippet draft and any original creation confirmation. Creation may already have completed; after leaving, review current Snippets before another edit. Continue?",
          "离开将清除片段草稿及原创建操作确认数据。创建可能已经完成；离开后请审阅当前片段，再进行编辑。要继续吗？",
        ),
      ))
    )
      return false;
    if (
      importHandle.current?.hasPending() &&
      !(await confirm(
        t(
          "Leaving clears the original import held in this tab. The import may have completed and cannot be confirmed after dismissal. Review current inventory before another import; absence or similar fields cannot establish the earlier outcome. Continue?",
          "离开将清除此标签页保留的原导入操作。导入可能已经完成，丢弃后无法确认。再次导入前请检查当前资产；资产不存在或字段相似都不能证明此前的结果。要继续吗？",
        ),
      ))
    )
      return false;
    if (importHandle.current?.hasPending()) setImportReviewRequired(true);
    importHandle.current?.dispose();
    setCsvImport(false);
    if (!invitationHandle.current?.hasSecret()) return true;
    if (
      !(await confirm(
        t(
          "Leaving this view clears its separate invitation password and original confirmation payload. An unresolved outcome cannot be recovered after dismissal. Continue?",
          "离开此页面将清除单独的邀请密码及原确认请求。丢弃后无法恢复尚未确认的原操作。要继续吗？",
        ),
      ))
    )
      return false;
    invitationHandle.current.dispose();
    return true;
  }

  async function sessionAction(action: () => void | Promise<void>) {
    if (!(await guardLeave())) return;
    if (
      pending.current &&
      !(await confirm(
        t(
          "This tab holds an unresolved original operation. Leaving the session loses its in-memory confirmation data. Review current state after signing in again; a new session cannot prove the old operation's outcome. Continue?",
          "本标签页保留了一项尚未确认的原操作。离开会话将丢失其内存中的确认数据。重新登录后请查看当前状态；新会话不能证明原操作结果。要继续吗？",
        ),
      ))
    )
      return;
    snippetHandle.current?.dispose();
    await action();
  }

  async function discover(append = false) {
    const page = await api.organizations(
      append ? (teamNext ?? undefined) : undefined,
    );
    if (!mounted.current) return;
    setTeams((items) => (append ? [...items, ...page.items] : page.items));
    setTeamNext(page.next_cursor);
  }

  async function load(target: Section, selected = team, append = false) {
    if (
      target === "join" ||
      target === "audit" ||
      target === "grants" ||
      target === "requests" ||
      target === "snippets" ||
      !selected
    )
      return;
    const cursor = append ? (next ?? undefined) : undefined;
    if (target === "settings") {
      const login = api.transport.sessionGeneration;
      try {
        const current = await api.organization(selected.id);
        if (mounted.current && login === api.transport.sessionGeneration) {
          setTeam(current);
          setTeams((items) => items.map((item) => item.id === current.id ? current : item));
          setReviewedSettingsTeam({ id: current.id, login });
          setResourceReview((stale) =>
            stale === `${current.id}/settings` ? undefined : stale,
          );
        }
      } catch (error) {
        if (
          mounted.current &&
          error instanceof RequestFailure &&
          [401, 403, 404].includes(error.status)
        )
          setReviewedSettingsTeam(undefined);
        throw error;
      }
    } else if (target === "members") {
      const login = api.transport.sessionGeneration;
      try {
        if (!append) {
          setMembers([]);
          setNext(null);
          const current = await api.organization(selected.id);
          if (!mounted.current || login !== api.transport.sessionGeneration) return;
          setTeam(current);
          setTeams((items) => items.map((item) => item.id === current.id ? current : item));
        } else if (membersLogin.current !== login) throw new RequestFailure("sign_in_required");
        const page = await api.members(selected.id, cursor);
        if (!mounted.current || login !== api.transport.sessionGeneration) return;
        membersLogin.current = login;
        setResourceReview((current) =>
          current === `${selected.id}/members` ? undefined : current,
        );
        setMembers((items) => append ? [...items, ...page.items] : page.items);
        setNext(page.next_cursor);
      } catch (error) {
        requireResourceReview("members");
        throw error;
      }
    } else if (target === "invitations") {
      if (!append) setInvitations([]);
      const page = await api.invitations(selected.id, cursor);
      if (mounted.current) {
        if (!append)
          setResourceReview((current) =>
            current === `${selected.id}/${target}` ? undefined : current,
          );
        setInvitations((items) =>
          append ? [...items, ...page.items] : page.items,
        );
        setNext(page.next_cursor);
      }
    } else {
      if (!append) setCatalog((items) => ({ ...items, [target]: [] }));
      const page = await api.list(selected.id, target, cursor);
      if (mounted.current) {
        if (target === "hosts" && !append) setImportReviewRequired(false);
        if (!append)
          setResourceReview((current) =>
            current === `${selected.id}/${target}` ? undefined : current,
          );
        setCatalog((items) => ({
          ...items,
          [target]: append ? [...items[target], ...page.items] : page.items,
        }));
        setNext(page.next_cursor);
      }
    }
  }

  async function navigate(target: Section) {
    if (["settings", "grants", "requests"].includes(target) && target === section && !createTeam) {
      setMenuOpen(false);
      heading.current?.focus();
      return;
    }
    if (!(await guardLeave())) return;
    setMenuOpen(false);
    setCreateTeam(false);
    setReviewedSettingsTeam(undefined);
    setSection(target);
    setEditor(undefined);
    setMemberEdit(undefined);
    setInviteForm(false);
    setNext(null);
    setFailure(undefined);
    setNotice("");
    await run(() => load(target));
  }

  async function selectTeam(id: string) {
    if (pending.current) return;
    if (!(await guardLeave())) return;
    const selected = teams.find((value) => value.id === id);
    showTeam(selected);
    if (selected) await run(() => load("hosts", selected));
  }

  function showTeam(selected?: OrganizationResource) {
    setMenuOpen(false);
    setCreateTeam(false);
    setTeam(selected);
    setReviewedSettingsTeam(undefined);
    setCatalog(emptyCatalog());
    setMembers([]);
    setInvitations([]);
    setEditor(undefined);
    setMemberEdit(undefined);
    setSection("hosts");
    setInviteForm(false);
    setNext(null);
  }

  function requireResourceReview(kind: CollectionKind | "invitations" | "members" | "settings") {
    if (!mounted.current || !team) return;
    setResourceReview(`${team.id}/${kind}`);
    if (kind === "settings") return;
    setEditor(undefined);
    setNext(null);
    if (kind === "invitations") {
      setInvitations([]);
      setInviteForm(false);
    } else if (kind === "members") {
      setMembers([]);
      setMemberEdit(undefined);
    } else setCatalog((items) => ({ ...items, [kind]: [] }));
  }

  function forgetMembership() {
    if (!mounted.current || !team) return;
    showTeam();
    setTeams((items) => items.filter((current) => current.id !== team.id));
  }

  async function mutateResource(
    kind: CollectionKind | "invitations" | "members" | "self" | "settings",
    change: () => Promise<unknown>,
  ) {
    const login = api.transport.sessionGeneration;
    try {
      if (kind === "settings" && reviewedSettingsTeam?.login !== login)
        throw new RequestFailure("session_changed");
      await change();
      if (login !== api.transport.sessionGeneration)
        throw new RequestFailure("session_changed", 0, true);
    } catch (error) {
      if (
        !(error instanceof RequestFailure) ||
        error.changed ||
        [401, 403, 404, 412].includes(error.status) ||
        error.code === "session_changed"
      ) {
        if (kind === "self") forgetMembership();
        else {
          if (kind === "settings" && error instanceof RequestFailure &&
            [401, 403, 404].includes(error.status))
            setReviewedSettingsTeam(undefined);
          requireResourceReview(kind);
        }
      }
      throw error;
    }
  }

  async function prepareEditor(
    kind: CollectionKind,
    { original, simple = false, loginHostId }: {
      original?: AnyResource;
      simple?: boolean;
      loginHostId?: string;
    } = {},
  ) {
    if (!team || pending.current) return;
    if (resourceReview === `${team.id}/${kind}`) {
      if (section !== kind) await navigate(kind);
      return;
    }
    await run(async () => {
      const login = api.transport.sessionGeneration;
      let denied = false;
      const cursors: Partial<Record<CollectionKind | "members", string>> = {};
      const keys = simple
        ? kinds.filter((key) => key !== "policies")
        : kind === "hosts" ||
            kind === "access-profiles" ||
            kind === "host-groups" ||
            kind === "routes"
          ? ([
              "hosts",
              "host-groups",
              "access-profiles",
              "routes",
            ] as CollectionKind[])
          : [];
      const results = await Promise.allSettled(
        keys.map(async (key) => {
          if (mounted.current) {
            setCatalog((items) => ({ ...items, [key]: [] }));
            if (key === section) setNext(null);
          }
          const page = await api.list(team.id, key);
          if (mounted.current && login === api.transport.sessionGeneration) {
            setCatalog((items) => ({ ...items, [key]: page.items }));
            if (key === section) setNext(page.next_cursor);
          }
          if (page.next_cursor) cursors[key] = page.next_cursor;
        }),
      );
      if (results.some((result) => result.status === "rejected")) denied = true;
      if (simple || kind === "groups") {
        try {
          setMembers([]);
          const page = await api.members(team.id);
          if (mounted.current && login === api.transport.sessionGeneration)
            setMembers(page.items);
          if (page.next_cursor) cursors.members = page.next_cursor;
        } catch {
          denied = true;
        }
      }
      if (!mounted.current || login !== api.transport.sessionGeneration) return;
      let loginHost: ResourcesByKind["hosts"] | undefined;
      if (loginHostId) {
        try {
          loginHost = await api.readResource(team.id, "hosts", loginHostId);
        } catch (error) {
          requireResourceReview("hosts");
          throw error;
        }
      }
      let current: AnyResource | undefined;
      if (original) {
        try {
          current = await api.readResource(team.id, kind, original.id);
          if (kind === "groups" && (current.data as GroupResource["data"]).source !== "local")
            throw new RequestFailure("policy.denied", 403);
        } catch (error) {
          requireResourceReview(kind);
          throw error;
        }
      }
      if (!mounted.current || login !== api.transport.sessionGeneration) return;
      setDependencyWarning(denied);
      setDependencyNext(cursors);
      setEditor({ kind, original: current, simple, loginHost });
    });
  }

  async function loadMoreDependencies() {
    if (!team) return;
    await run(async () => {
      const login = api.transport.sessionGeneration;
      const cursors = { ...dependencyNext };
      const results = await Promise.allSettled(
        Object.entries(dependencyNext).map(async ([name, cursor]) => {
          const key = name as CollectionKind | "members";
          try {
            const page =
              key === "members"
                ? await api.members(team.id, cursor)
                : await api.list(team.id, key, cursor);
            if (mounted.current && login === api.transport.sessionGeneration) {
              if (key === section) setNext(page.next_cursor);
              if (key === "members")
                setMembers((items) => [
                  ...items,
                  ...(page.items as TeamMemberResource[]),
                ]);
              else
                setCatalog((items) => ({
                  ...items,
                  [key]: [...items[key], ...page.items],
                }));
            }
            if (page.next_cursor) cursors[key] = page.next_cursor;
            else delete cursors[key];
          } catch (error) {
            delete cursors[key];
            if (mounted.current && login === api.transport.sessionGeneration) {
              if (key === section) setNext(null);
              if (key === "members") setMembers([]);
              else setCatalog((items) => ({ ...items, [key]: [] }));
            }
            throw error;
          }
        }),
      );
      if (mounted.current && login === api.transport.sessionGeneration) {
        setDependencyNext(cursors);
        if (results.some((result) => result.status === "rejected"))
          setDependencyWarning(true);
      }
    });
  }

  async function attemptPending() {
    const operation = pending.current;
    if (!operation || operation.deadline <= Date.now())
      throw new Error("original_receipt_expired");
    if (operation.api !== api || operation.generation !== api.transport.sessionGeneration)
      throw new RequestFailure("sign_in_required");
    await operation.run();
    if (mounted.current && operation.generation !== api.transport.sessionGeneration)
      throw new RequestFailure("sign_in_required");
  }

  function clearReceipt() {
    pending.current = undefined;
    if (mounted.current) setPendingVersion((value) => value + 1);
  }

  async function receipt(
    label: string,
    id: string,
    action: () => Promise<void>,
    onDiscard?: () => void,
  ) {
    if (pending.current) throw new Error("original_operation_pending");
    pending.current = {
      label,
      id,
      deadline: Date.now() + 86_400_000,
      api,
      generation: api.transport.sessionGeneration,
      run: action,
      onDiscard,
    };
    setPendingVersion((value) => value + 1);
    try {
      await attemptPending();
    } catch (error) {
      // A definite initial refusal can release the draft. A later refusal cannot
      // establish what happened during a previously uncertain request.
      if (
        pending.current &&
        error instanceof RequestFailure &&
        !error.changed &&
        !error.retryable &&
        error.code !== "session_changed"
      )
        clearReceipt();
      throw error;
    }
  }

  async function save(fields: AnyFields) {
    if (!team || !editor || pending.current || resourceReview === `${team.id}/${editor.kind}`) return;
    const selected = team;
    const edit = editor;
    const login = api.transport.sessionGeneration;
    const desired = structuredClone(fields);
    await run(
      async () => {
        const execSave = async () => {
          const write = () =>
            api.save(selected.id, edit.kind, desired, edit.original, creation);
          if (edit.original) await mutateResource(edit.kind, write);
          else await write();
          if (!mounted.current || login !== api.transport.sessionGeneration) return;
          if (creation) clearReceipt();
          setEditor(undefined);
          await load(edit.kind, selected);
          if (edit.loginHost && mounted.current) await load("hosts", selected);
        };
        const creation = edit.original
          ? undefined
          : { id: operationId(), key: operationId() };
        if (creation)
          await receipt(
            t("Create resource", "创建资源"),
            creation.id,
            execSave,
            () => {
              setSection(edit.kind);
              requireResourceReview(edit.kind);
            },
          );
        else await execSave();
      },
      t(
        "Resource saved. Current server permissions still apply to every use.",
        "资源已保存。每次使用仍需通过服务器的当前权限检查。",
      ),
    );
  }

  async function deleteResource(kind: CollectionKind, item: AnyResource) {
    if (!team || pending.current || resourceReview === `${team.id}/${kind}`) return;
    const login = api.transport.sessionGeneration;
    if (
      !(await confirm(
        t(
          `Delete “${resourceName(item)}” from ${team.data.name}?\n${item.id}\n\nActive references prevent deletion. If the result is unclear, refresh and review. Deletion is never retried automatically.`,
          `要从团队「${team.data.name}」删除「${resourceName(item)}」吗？\n${item.id}\n\n有效引用会阻止删除。若结果不明确，请刷新并检查。系统不会自动重试删除。`,
        ),
        t("Delete resource", "删除资源"),
      )) ||
      !mounted.current ||
      login !== api.transport.sessionGeneration
    )
      return;
    await run(async () => {
      await mutateResource(kind, () => api.remove(team.id, kind, item));
      if (mounted.current && login === api.transport.sessionGeneration)
        await load(kind);
    }, t("Resource deletion confirmed.", "资源删除已确认。"));
  }

  async function editMember(item: TeamMemberResource) {
    if (!team || disabled || pending.current || needsRefresh) return;
    await run(async () => {
      try {
        const login = membersLogin.current;
        if (login !== api.transport.sessionGeneration) throw new RequestFailure("sign_in_required");
        const current = await api.member(team.id, item);
        if (!mounted.current || login !== api.transport.sessionGeneration) return;
        if (current.data.status === "removed")
          throw new RequestFailure("organization.not_found", 404);
        if (!owner && current.data.roles.includes("owner"))
          throw new RequestFailure("policy.denied", 403);
        setMembers((items) => items.map((m) => m.id === current.id ? current : m));
        setMemberEdit(current);
        setMemberRoles(current.data.roles);
        setMemberStatus(current.data.status);
      } catch (error) {
        requireResourceReview("members");
        throw error;
      }
    });
  }

  async function changeMember(item: TeamMemberResource, action: "save" | "remove") {
    if (!team || disabled || pending.current || needsRefresh ||
      item.data.status === "removed" || (!owner && item.data.roles.includes("owner"))) return;
    const login = membersLogin.current;
    if (action === "save") {
      if (!memberRoles.length || (!owner && memberRoles.includes("owner")) || !(await guardLeave())) return;
    } else {
      const question = t(
        `Remove ${item.data.username} from ${team.data.name}? Personal data, other teams and existing copies remain.`,
        `要将 ${item.data.username} 移出团队“${team.data.name}”吗？个人数据、其他团队及已有副本将保留。`,
      );
      if (!(await confirm(
        `${question}\n\n${memberRevocation} ${restoreLimits}\n\n${sshAccess}`,
        t("Remove member", "移除成员"),
      ))) return;
    }
    if (!mounted.current) return;
    const self = item.data.account_id === api.accountId;
    await run(async () => {
      await mutateResource(self ? "self" : "members", async () => {
        if (login !== api.transport.sessionGeneration) throw new RequestFailure("session_changed");
        if (action === "remove") await api.removeMember(team.id, item);
        else await api.updateMember(team.id, item, { roles: memberRoles, status: memberStatus });
      });
      if (!mounted.current || login !== api.transport.sessionGeneration) return;
      setMemberEdit(undefined);
      if (self) {
        forgetMembership();
        await discover();
      } else await load("members");
    }, action === "save"
      ? t("Membership updated.", "成员资格已更新。")
      : t("Member removed from this team.", "成员已从此团队移除。"));
  }

  const needsRefresh = Boolean(team && resourceReview === `${team.id}/${section}`);
  const sectionItems: AnyResource[] = kinds.includes(section as CollectionKind)
    ? catalog[section as CollectionKind]
    : [];
  const owner = Boolean(team?.data.membership.roles.includes("owner"));
  const settingsCurrent = team && reviewedSettingsTeam?.id === team.id &&
    reviewedSettingsTeam.login === api.transport.sessionGeneration && !session.blocked && !session.expired;
  const settingsDisabled = disabled || !settingsCurrent || needsRefresh || Boolean(pending.current);
  const setupContext =
    profile && settingsCurrent &&
    (owner || team.data.membership.roles.includes("administrator"))
      ? `${profile.id}:${team.id}:${team.data.membership.id}:${api.transport.sessionGeneration}`
      : undefined;
  const catalogAssets = kinds
    .filter((kind) => !["groups", "policies"].includes(kind))
    .flatMap((kind) =>
      catalog[kind].map((resource) => ({
        type: (
          {
            hosts: 1,
            "access-profiles": 2,
            routes: 4,
            "host-groups": 5,
            snippets: 7,
            groups: 5,
            policies: 5,
          } as const
        )[kind],
        id: resource.id,
        label: resourceName(resource),
        kind,
        resource,
      })),
    );

  const date = (value: string) =>
    new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <ConsoleHeader
        contextLabel={t("Team console", "团队控制台")}
        rightSlot={
          <div className="hidden max-w-52 items-center gap-2 border-l border-border pl-3 lg:flex">
            <HostEgg seed={profile?.id ?? username} size="0.875rem" active />
            <span className="truncate font-mono text-[0.6875rem] text-muted-foreground" title={username}>{username}</span>
          </div>
        }
        sessionControls={{
          busy: session.busy,
          lockDisabled: false,
          signOutDisabled:
            busy ||
            importBusy ||
            grantBusy ||
            requestBusy ||
            issuerBusy ||
            linkBusy ||
            session.busy ||
            session.retryBlocked ||
            session.expired,
          lockLabel: t("Lock this tab", "锁定此标签页"),
          signOutLabel: session.blocked
            ? t("Retry sign out", "重试退出登录")
            : t("Sign out", "退出登录"),
          onLock: () => void sessionAction(onLock),
          onSignOut: () => void sessionAction(onSignOut),
        }}
      />

      {session.message ? (
        <div className="px-4 pt-3">
          <Alert variant="destructive" role="alert">
            <AlertDescription className="select-text">
              <p className="m-0 wrap-anywhere" tabIndex={-1} ref={signOutFeedback}>
                {session.message}
              </p>
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="flex max-h-[76dvh] min-h-0 shrink-0 flex-col border-b-(length:--scoplen-border-width) border-border bg-inset/25 md:max-h-none md:w-(--scoplen-sidebar-width) md:border-r-(length:--scoplen-border-width) md:border-b-0">
          <div className="flex shrink-0 items-center gap-2 px-4 py-3 md:pt-5">
            <ChoiceSelect
              className="min-w-0 flex-1 max-md:[&>span]:sr-only"
              label={t("Current team", "当前团队")}
              placeholder={t("Select a team…", "选择团队…")}
              value={team?.id ?? ""}
              disabled={disabled || Boolean(pending.current)}
              onChange={(id) => void selectTeam(id)}
              options={teams.map((item) => ({
                id: item.id,
                label: item.data.name,
                detail: displayRoles(item.data.membership.roles),
              }))}
            />

            {team ? (
              <Button
                ref={menuButton}
                variant="secondary"
                className="h-10 px-3 md:hidden"
                aria-expanded={menuOpen}
                aria-controls="team-menu"
                onClick={() => setMenuOpen(!menuOpen)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setMenuOpen(false);
                }}
              >
                {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
                {t("Menu", "菜单")}
              </Button>
            ) : null}
          </div>

          <div
            id="team-menu"
            className={cn(
              "min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-4 md:flex md:pb-5",
              team && !menuOpen ? "hidden" : "flex",
            )}
            onKeyDown={(event) => {
              if (event.key === "Escape" && menuOpen) {
                event.preventDefault();
                setMenuOpen(false);
                menuButton.current?.focus();
              }
            }}
          >
            <div className="flex flex-wrap gap-1 border-b border-border pb-3">
              <Button
                variant="ghost"
                size="sm"
                className="h-9 px-2 md:h-8"
                disabled={disabled || Boolean(pending.current)}
                onClick={() =>
                  void (async () => {
                    if (await guardLeave()) {
                      setMenuOpen(false);
                      setCreateTeam(true);
                    }
                  })()
                }
              >
                <Plus aria-hidden="true" className="size-3.5" />
                {t("Create", "创建团队")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-9 px-2 md:h-8"
                disabled={disabled}
                onClick={() => void navigate("join")}
              >
                {t("Join", "加入")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-9 px-2 md:h-8"
                disabled={disabled}
                onClick={() => void run(() => discover())}
              >
                <RefreshCw aria-hidden="true" className="size-3.5" />
                {t("Refresh", "刷新")}
              </Button>
            </div>

            {teamNext ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={disabled}
                onClick={() => void run(() => discover(true))}
              >
                {t("Load more teams", "加载更多团队")}
              </Button>
            ) : null}

            {team ? (
              <div className="scoplen-section flex flex-col gap-4 pt-1">
                <div className="flex items-center gap-2.5 border-b border-border pb-3">
                  <HostEgg seed={team.id} size="1.5rem" active />
                  <div className="min-w-0 flex-1">
                    <p className="m-0 truncate text-xs font-medium text-foreground">
                      {team.data.name}
                    </p>
                    <p className="mt-0.5 mb-0 truncate text-[0.6875rem] text-muted-foreground">
                      {displayRoles(team.data.membership.roles)}
                    </p>
                  </div>
                </div>

                <nav
                  aria-label={t("Team areas", "团队功能")}
                  className="flex flex-col gap-3 md:gap-4"
                >
                  {navGroups.map((group) => (
                    <div key={group.titleEn}>
                      <h2 className="mt-0 mb-1.5 px-2 text-[0.625rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                        {t(group.titleEn, group.titleZh)}
                      </h2>
                      <ul className="m-0 grid list-none grid-cols-2 gap-0.5 p-0 sm:grid-cols-3 md:grid-cols-1">
                        {group.items.map((item) => {
                          const active = section === item && !createTeam;
                          return (
                            <li key={item} className="relative">
                              {active ? <Pick /> : null}
                              <button
                                type="button"
                                aria-current={active ? "page" : undefined}
                                disabled={disabled}
                                onClick={() => void navigate(item)}
                                className={cn(
                                  "flex min-h-10 w-full items-center rounded-md pr-3 pl-3 text-left text-[0.8125rem] wrap-anywhere transition-colors duration-(--duration-micro) md:min-h-8",
                                  active
                                    ? "bg-raised font-medium text-foreground"
                                    : "text-muted-foreground hover:bg-inset hover:text-foreground",
                                )}
                              >
                                {labels[item]}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </nav>
              </div>
            ) : null}

            <p className="mt-auto mb-0 hidden text-[0.6875rem] leading-relaxed text-muted-foreground md:block">
              {t(
                "Team data is visible to this deployment. Personal vaults and device keys are opened only in the desktop app.",
                "团队数据可由此部署读取。个人保险库及设备密钥仅在桌面端打开。",
              )}
            </p>
          </div>
        </aside>

        <main
          id="team-main"
          tabIndex={-1}
          onFocus={() => {
            if (menuOpen) setMenuOpen(false);
          }}
          aria-busy={busy || importBusy || issuerBusy}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-4 focus:outline-none sm:px-7 sm:py-7 lg:px-10"
        >
          <div
            key={createTeam ? "create" : section}
            className="scoplen-section ui-content-width flex flex-col gap-4 sm:gap-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4 sm:pb-5">
              <div className="min-w-0">
                <p className="m-0 text-xs font-medium wrap-anywhere text-muted-foreground">
                  {team?.data.name ?? t("Your Account", "您的账号")}
                </p>
                <h1
                  ref={heading}
                  tabIndex={-1}
                  className="ui-display mt-1 mb-0 text-xl outline-none sm:text-2xl"
                >
                  {createTeam ? t("Create a team", "创建团队") : labels[section]}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2 max-sm:[&_button]:h-9 max-sm:[&_button]:px-2">
                {team &&
                section !== "join" &&
                section !== "audit" &&
                section !== "grants" &&
                section !== "requests" &&
                section !== "snippets" &&
                !editor &&
                !memberEdit &&
                !csvImport &&
                !createTeam ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled}
                    title={t("Refresh view", "刷新当前列表")}
                    onClick={() => void run(() => load(section))}
                  >
                    <RefreshCw aria-hidden="true" className="size-3.5" />
                    <span className="max-sm:sr-only">{t("Refresh view", "刷新当前列表")}</span>
                  </Button>
                ) : null}

                {team &&
                kinds.includes(section as CollectionKind) &&
                section !== "snippets" &&
                !editor &&
                !csvImport &&
                !createTeam ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={disabled || Boolean(pending.current) || needsRefresh}
                    onClick={() =>
                      void prepareEditor(section as CollectionKind)
                    }
                  >
                    <Plus aria-hidden="true" className="size-3.5" />
                    {t("Create", "创建")}
                  </Button>
                ) : null}

                {team && section === "policies" && !editor && !createTeam ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled || Boolean(pending.current) || needsRefresh}
                    onClick={() =>
                      void prepareEditor("policies", { simple: true })
                    }
                  >
                    <ShieldPlus aria-hidden="true" className="size-3.5" />
                    {t("Create simple rule", "创建简单规则")}
                  </Button>
                ) : null}

                {team &&
                profile &&
                section === "hosts" &&
                !editor &&
                !csvImport &&
                !createTeam ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={
                      disabled ||
                      Boolean(pending.current) ||
                      importReviewRequired ||
                      needsRefresh ||
                      failure !== undefined
                    }
                    onClick={() => {
                      setFailure(undefined);
                      setNotice("");
                      setCsvImport(true);
                    }}
                  >
                    <FileUp aria-hidden="true" className="size-3.5" />
                    {t("Import Hosts", "导入主机")}
                  </Button>
                ) : null}

                {team &&
                section === "invitations" &&
                !inviteForm &&
                !createTeam ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={disabled || Boolean(pending.current) || needsRefresh}
                    onClick={() => setInviteForm(true)}
                  >
                    <UserPlus aria-hidden="true" className="size-3.5" />
                    {t("Invite by username", "通过用户名邀请")}
                  </Button>
                ) : null}
              </div>
            </div>

            {notice ? (
              <Alert variant="info" role="status">
                <AlertDescription className="select-text">
                  {notice}
                </AlertDescription>
              </Alert>
            ) : null}

            {failure !== undefined ? (
              <Alert variant="destructive" role="alert" className="text-foreground">
                <AlertDescription className="select-text wrap-anywhere">
                  {requestFeedback(failure, t)}
                </AlertDescription>
              </Alert>
            ) : null}

            {needsRefresh && !pending.current ? (
              <Alert variant="info">
                <AlertDescription>
                  {t(
                    "Choose Refresh view and review the current resources before making another change.",
                    "请点击“刷新当前列表”，查看最新资源后再进行更改。",
                  )}
                </AlertDescription>
              </Alert>
            ) : null}

            {importReviewRequired && !csvImport ? (
              <Alert variant="info" role="status">
                <AlertDescription>
                  {t(
                    "An earlier import remains unresolved. Refresh and review Hosts before another import. Current state cannot establish that earlier outcome.",
                    "此前的导入结果仍未确认。再次导入前，请刷新并检查主机。当前状态不能证明此前的结果。",
                  )}
                </AlertDescription>
              </Alert>
            ) : null}

            {pending.current ? (
              <Alert
                variant="destructive"
                className="text-foreground wrap-anywhere"
                data-version={pendingVersion}
              >
                <h2 className="m-0 text-sm font-semibold">
                  {t("Original operation retained", "原操作已保留")}
                </h2>
                <AlertDescription className="select-text flex flex-col gap-2">
                  <p className="m-0 font-medium">{pending.current.label}</p>
                  <p className="m-0 font-mono text-xs">{pending.current.id}</p>
                  <p className="m-0">
                    {t(
                      "Confirm only the original key and payload within its original 24-hour window. No retry runs automatically. Refreshing a list cannot prove this operation's outcome.",
                      "请在原 24 小时期限内，仅使用原操作键及请求确认。不会自动重试，刷新列表也无法证明此操作的结果。",
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={
                        disabled || pending.current.deadline <= Date.now()
                      }
                      onClick={() =>
                        void run(
                          attemptPending,
                          t(
                            "Original operation confirmed.",
                            "原操作已确认。",
                          ),
                        )
                      }
                    >
                      {t("Confirm original operation", "确认原操作")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      onClick={() =>
                        void (async () => {
                          if (
                            await confirm(
                              t(
                                "Discard this original confirmation data? Its outcome remains unresolved. Review current state before creating a replacement.",
                                "要丢弃原确认数据吗？其结果仍未确认。创建替代操作前，请先检查当前状态。",
                              ),
                            )
                          ) {
                            pending.current?.onDiscard?.();
                            clearReceipt();
                          }
                        })()
                      }
                    >
                      {t("Discard after review", "审阅后丢弃")}
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            ) : null}

            {createTeam ? (
              <Card className="scoplen-rise">
                <CardHeader>
                  <CardTitle as="h2">{t("Create a team", "创建团队")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      const name = String(
                        new FormData(event.currentTarget).get("name"),
                      );
                      const key = operationId();
                      void run(
                        () =>
                          receipt(
                            t("Create team", "创建团队"),
                            key,
                            async () => {
                              const result = await api.createTeam(name, key);
                              clearReceipt();
                              if (!mounted.current) return;
                              showTeam(result);
                              await discover();
                              await load("hosts", result);
                            },
                          ),
                        t(
                          "Team created. You are its initial Owner.",
                          "团队已创建，您是初始所有者。",
                        ),
                      );
                    }}
                  >
                    <FieldGroup>
                      <FormField label={t("Team name", "团队名称")}>
                        <Input
                          name="name"
                          required
                          maxLength={128}
                          disabled={disabled || Boolean(pending.current)}
                        />
                      </FormField>
                      <p className="m-0 text-xs text-muted-foreground">
                        {t(
                          "The deployment controls who may create teams. Creation does not move or expose Personal inventory.",
                          "部署控制谁可以创建团队。创建团队不会移动或公开个人资产。",
                        )}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={disabled || Boolean(pending.current)}
                        >
                          {t("Create team", "创建团队")}
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={disabled}
                          onClick={() => setCreateTeam(false)}
                        >
                          {t("Cancel", "取消")}
                        </Button>
                      </div>
                    </FieldGroup>
                  </form>
                </CardContent>
              </Card>
            ) : (section === "join" || section === "invitations") &&
              (session.expired || session.blocked) ? (
              <Alert variant="info">
                <AlertDescription>
                  {t(
                    "Invitations are hidden while this session is ending or expired. Sign in to review current invitations or memberships.",
                    "会话正在结束或已过期，邀请已隐藏。请重新登录后查看当前邀请或成员资格。",
                  )}
                </AlertDescription>
              </Alert>
            ) : section === "join" ? (
              <InvitationPanel
                key={`join:${api.transport.sessionGeneration}`}
                disabled={session.busy || Boolean(pending.current)}
                api={api}
                shared={shared.invitations}
                ownerAllowed={false}
                initialTarget={initialTarget}
                handle={invitationHandle}
                confirm={confirm}
                onBusy={setBusy}
                onFailure={setFailure}
                onChanged={async () => {
                  await discover();
                }}
              />
            ) : !team ? (
              <EmptyState mood="awake" look={{ x: 0, y: -0.5 }} large>
                <h2 className="ui-display m-0 text-xl text-foreground">
                  {teams.length
                    ? t("Choose a team to continue", "请选择团队以继续")
                    : t("No teams loaded", "尚无团队")}
                </h2>
                <p className="mt-2 mb-0 max-w-md">
                  {t(
                    "Select a current membership, create a team if your deployment permits it, or join an addressed invitation. Team discovery does not require asset visibility.",
                    "可选择当前团队、在部署许可时创建团队，或接受指定接收者的邀请。发现自己的团队不需要资产可见权限。",
                  )}
                </p>
                {profile ? (
                  <p className="select-text mt-3 mb-0 font-mono text-xs text-muted-foreground">
                    {t("Current Account", "当前账号")}: {profile.id}
                  </p>
                ) : null}
              </EmptyState>
            ) : section === "snippets" ? (
              session.blocked || session.expired || !profile ? (
                <Alert variant="info" role="status">
                  <AlertDescription>
                    {t(
                      "Snippets are unavailable while this session is ending or expired. Sign in again to continue.",
                      "会话正在结束或已过期，片段已隐藏。请重新登录以继续。",
                    )}
                  </AlertDescription>
                </Alert>
              ) : (
                <SnippetPanel
                  key={`${team.id}:${profile.id}`}
                  teamApi={api}
                  organization={team.id}
                  account={profile.id}
                  disabled={busy || session.busy || Boolean(pending.current)}
                  handle={snippetHandle}
                  onBusy={setSnippetBusy}
                />
              )
            ) : section === "grants" ? (
              session.busy || session.blocked || session.expired ? (
                <Alert variant="info" role="status">
                  <AlertDescription>
                    {t(
                      "Host Grants are unavailable while this session is ending or expired. Sign in again to continue.",
                      "会话正在结束或已过期，主机连接授权已隐藏。请重新登录以继续。",
                    )}
                  </AlertDescription>
                </Alert>
              ) : (
                <GrantPanel
                  key={`${team.id}:${api.transport.sessionGeneration}`}
                  teamApi={api}
                  organization={team.id}
                  disabled={busy || session.busy || Boolean(pending.current)}
                  handle={grantHandle}
                  onBusy={setGrantBusy}
                />
              )
            ) : section === "requests" ? (
              session.busy || session.blocked || session.expired || !profile ? (
                <Alert variant="info" role="status">
                  <AlertDescription>
                    {t(
                      "Requests are unavailable while this session is ending or expired. Sign in again to continue.",
                      "会话正在结束或已过期，访问申请已隐藏。请重新登录以继续。",
                    )}
                  </AlertDescription>
                </Alert>
              ) : (
                <AccessRequestPanel
                  key={`${team.id}:${profile.id}:${api.transport.sessionGeneration}`}
                  teamApi={api}
                  organization={team.id}
                  account={profile.id}
                  disabled={busy || session.busy || Boolean(pending.current)}
                  handle={requestHandle}
                  onBusy={setRequestBusy}
                />
              )
            ) : section === "audit" ? (
              session.busy || session.blocked || session.expired ? (
                <Alert variant="info" role="status">
                  <AlertDescription>
                    {t(
                      "Audit is unavailable while this session is ending or expired. Sign in again to continue.",
                      "会话正在结束或已过期，审计内容已隐藏。请重新登录以继续。",
                    )}
                  </AlertDescription>
                </Alert>
              ) : (
                <AuditPanel
                  key={team.id}
                  transport={api.transport}
                  organization={team.id}
                  disabled={busy || session.busy}
                />
              )
            ) : csvImport && section === "hosts" && profile ? (
              session.busy || session.blocked || session.expired ? (
                <Alert variant="info" role="status">
                  <AlertDescription>
                    {t(
                      "Import is unavailable while this session is ending or expired. Sign in again and review current inventory.",
                      "会话正在结束或已过期，导入已隐藏。请重新登录并检查当前资产。",
                    )}
                  </AlertDescription>
                </Alert>
              ) : (
                <InventoryImportPanel
                  key={`${team.id}:${profile.id}:${api.transport.sessionGeneration}`}
                  teamApi={api}
                  organization={team.id}
                  account={profile.id}
                  parser={shared.csv}
                  openssh={shared.openssh}
                  disabled={busy || session.busy}
                  handle={importHandle}
                  onBusy={setImportBusy}
                  onImported={() => load("hosts")}
                  onClose={() =>
                    void (async () => {
                      if (await guardLeave()) await run(() => load("hosts"));
                    })()
                  }
                />
              )
            ) : editor ? (
              <div className="flex flex-col gap-4">
                {dependencyWarning ||
                Object.keys(dependencyNext).length > 0 ? (
                  <Alert variant="info">
                    <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {t(
                          "Some choices are not visible or more pages are available. Existing opaque IDs are preserved. Load more choices below; missing visibility is never granted automatically.",
                          "部分选项不可见，或仍有后续页面。现有不透明 ID 会保留。可在下方加载更多选项；不会自动授予缺少的可见权限。",
                        )}
                      </span>
                      {Object.keys(dependencyNext).length > 0 ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={disabled || Boolean(pending.current)}
                          onClick={() => void loadMoreDependencies()}
                        >
                          {t("Load more choices", "加载更多选项")}
                        </Button>
                      ) : null}
                    </AlertDescription>
                  </Alert>
                ) : null}

                {editor.simple ? (
                  <SimpleRuleEditor
                    organization={team.id}
                    members={members}
                    groups={catalog.groups as GroupResource[]}
                    assets={catalogAssets}
                    shared={shared.rules}
                    disabled={disabled || Boolean(pending.current)}
                    saving={busy}
                    onSave={save}
                    onCancel={() => setEditor(undefined)}
                  />
                ) : (
                  <ResourceEditor
                    key={`${editor.kind}:${editor.original?.id ?? "new"}`}
                    kind={editor.kind}
                    original={editor.original}
                    loginHost={editor.loginHost}
                    inventory={catalog}
                    members={members}
                    disabled={disabled || Boolean(pending.current)}
                    saving={busy}
                    onSave={save}
                    onCancel={() => setEditor(undefined)}
                  />
                )}
              </div>
            ) : section === "members" ? (
              memberEdit ? (
                <div className="flex flex-col gap-5">
                  <Card className="scoplen-rise">
                    <CardHeader>
                      <CardTitle as="h2" className="flex items-center gap-2.5 wrap-anywhere">
                        <HostEgg seed={memberEdit.id} size="1.5rem" active />
                        <span>{memberEdit.data.username}</span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          void changeMember(memberEdit, "save");
                        }}
                      >
                        <FieldGroup>
                          <RoleOptions
                            roles={memberRoles}
                            onChange={setMemberRoles}
                            ownerAllowed={owner}
                            disabled={disabled}
                          />
                          <FormField label={t("Status", "状态")}>
                            <select
                              value={memberStatus}
                              onChange={(event) =>
                                setMemberStatus(
                                  event.target.value as "active" | "suspended",
                                )
                              }
                              disabled={disabled}
                              className="ui-select h-10 w-full px-3 text-sm"
                            >
                              <option value="active">
                                {t("Active", "有效")}
                              </option>
                              <option value="suspended">
                                {t("Suspended", "已停用")}
                              </option>
                            </select>
                          </FormField>
                          <p className="m-0 text-xs text-muted-foreground">
                            {t(
                              "Only an Owner may change an Owner. At least one active Owner must remain. A removed membership requires a new invitation.",
                              "仅所有者可以更改所有者。必须保留至少一名有效所有者。已移除的成员需要新邀请。",
                            )}
                          </p>
                          {memberStatus !== memberEdit.data.status ? (
                            <p role="status" className="m-0 text-sm wrap-anywhere">
                              {memberStatus === "suspended" ? (
                                <>
                                  {memberRevocation} {restoreLimits}
                                  <span className="mt-2 block">{sshAccess}</span>
                                </>
                              ) : restoreLimits}
                            </p>
                          ) : null}
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="submit"
                              variant="primary"
                              disabled={
                                disabled ||
                                Boolean(pending.current) ||
                                memberRoles.length === 0
                              }
                            >
                              {t("Save membership", "保存成员资格")}
                            </Button>
                            <Button
                              variant="secondary"
                              disabled={disabled}
                              onClick={async () => {
                                if (!(await guardLeave())) return;
                                setMemberEdit(undefined);
                                heading.current?.focus();
                              }}
                            >
                              {t("Cancel", "取消")}
                            </Button>
                          </div>
                        </FieldGroup>
                      </form>
                    </CardContent>
                  </Card>

                  {owner &&
                  profile &&
                  memberEdit.data.status === "active" &&
                  !session.blocked &&
                  !session.expired ? (
                    <MemberLinkPanel
                      key={`${team.id}:${memberEdit.id}:${profile.id}:${api.transport.sessionGeneration}`}
                      api={api}
                      organization={team.id}
                      membership={memberEdit.id}
                      named
                      teamName={team.data.name}
                      username={memberEdit.data.username}
                      disabled={
                        busy || session.busy || Boolean(pending.current)
                      }
                      handle={linkHandle}
                      onBusy={setLinkBusy}
                    />
                  ) : null}
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  <p className="m-0 text-sm text-muted-foreground">
                    {t(
                      "Membership and local groups govern this team only. Current server authorization is checked for every change.",
                      "成员资格与本地成员组仅影响此团队。每次更改都将检查服务器的当前授权。",
                    )}
                  </p>
                  <div className="ui-surface flex flex-col divide-y divide-border empty:hidden">
                    {members.map((item) => (
                      <article
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-inset/40 sm:gap-4"
                      >
                        <div className="flex min-w-0 grow basis-64 items-center gap-3 wrap-anywhere">
                          <HostEgg
                            seed={item.id}
                            size="1.5rem"
                            active={item.data.status === "active"}
                            attention={item.data.status === "suspended"}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="m-0 text-sm font-medium text-foreground">
                                {item.data.username}
                              </h2>
                              <Badge
                                variant={
                                  item.data.status === "active"
                                    ? "primary"
                                    : "destructive"
                                }
                              >
                                {statusNames[item.data.status]}
                              </Badge>
                            </div>
                            <p className="mt-0.5 mb-0 text-xs text-muted-foreground">
                              {displayRoles(item.data.roles)}
                            </p>
                            <p className="select-text mt-0.5 mb-0 font-mono text-[0.6875rem] text-muted-foreground">
                              {item.id}
                            </p>
                          </div>
                        </div>
                        <div className="ml-auto flex flex-wrap gap-2 max-sm:[&_button]:h-9">
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={t(`Edit ${item.data.username}`, `编辑 ${item.data.username}`)}
                            disabled={
                              disabled ||
                              Boolean(pending.current) ||
                              needsRefresh ||
                              (!owner && item.data.roles.includes("owner")) ||
                              item.data.status === "removed"
                            }
                            onClick={() => void editMember(item)}
                          >
                            {t("Edit", "编辑")}
                          </Button>
                          <Button
                            variant="ghost"
                            className="text-attention hover:bg-attention/10"
                            size="sm"
                            aria-label={t(`Remove ${item.data.username}`, `移除 ${item.data.username}`)}
                            disabled={
                              disabled ||
                              Boolean(pending.current) ||
                              needsRefresh ||
                              (!owner && item.data.roles.includes("owner")) ||
                              item.data.status === "removed"
                            }
                            onClick={() => void changeMember(item, "remove")}
                          >
                            {t("Remove", "移除")}
                          </Button>
                        </div>
                      </article>
                    ))}
                  </div>
                  {members.length === 0 && !busy ? (
                    <EmptyState>
                      <p className="m-0 max-w-sm">
                        {t(
                          "No members are loaded. Refresh this view; your current permissions may restrict the directory.",
                          "尚未加载成员。请刷新此列表；当前权限可能限制了成员目录访问。",
                        )}
                      </p>
                    </EmptyState>
                  ) : null}
                </div>
              )
            ) : section === "invitations" ? (
              <div className="flex flex-col gap-4">
                {inviteForm ? (
                  <InvitationPanel
                    key={`create:${team.id}:${api.transport.sessionGeneration}`}
                    disabled={session.busy || Boolean(pending.current)}
                    api={api}
                    shared={shared.invitations}
                    organization={team.id}
                    ownerAllowed={owner}
                    handle={invitationHandle}
                    confirm={confirm}
                    onBusy={setBusy}
                    onFailure={setFailure}
                    onChanged={async () => {
                      await load("invitations");
                    }}
                    onClose={(unresolved) => {
                      if (unresolved) requireResourceReview("invitations");
                      else setInviteForm(false);
                      heading.current?.focus();
                    }}
                  />
                ) : null}

                <div className="flex flex-col gap-2">
                  {invitations.map((item) => (
                    <article
                      key={item.id}
                      className="ui-surface flex flex-wrap items-center justify-between gap-4 px-4 py-3 wrap-anywhere"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <HostEgg seed={item.id} size="1.5rem" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="m-0 text-sm font-medium text-foreground">
                              {item.data.recipient_username}
                            </h2>
                            <Badge variant="outline">
                              {statusNames[item.data.status]}
                            </Badge>
                          </div>
                          <p className="mt-0.5 mb-0 text-xs text-muted-foreground">
                            {displayRoles(item.data.roles)} ·{" "}
                            {t("Expires", "到期")}: {date(item.data.expires_at)}
                          </p>
                          <p className="select-text mt-0.5 mb-0 font-mono text-[0.6875rem] text-muted-foreground">
                            {item.id}
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={
                          disabled ||
                          inviteForm ||
                          Boolean(pending.current) ||
                          needsRefresh ||
                          !["pending", "locked", "revoked"].includes(
                            item.data.status,
                          )
                        }
                        onClick={() =>
                          void (async () => {
                            if (
                              await confirm(
                                t(
                                  "Revoke this selected invitation? It will no longer allow joining. This does not remove an accepted member. A lost or unconfirmed reply requires refresh and review.",
                                  "要撤销所选邀请吗？撤销后将无法用它加入团队，但不会移除已接受邀请的成员。响应丢失或未确认时需要刷新并审阅。",
                                ),
                              )
                            )
                              await run(
                                async () => {
                                  await mutateResource("invitations", () => api.revoke(team.id, item));
                                  await load("invitations");
                                },
                                t(
                                  "Invitation revocation confirmed.",
                                  "邀请撤销已确认。",
                                ),
                              );
                          })()
                        }
                      >
                        {t("Revoke", "撤销")}
                      </Button>
                    </article>
                  ))}
                </div>

                {invitations.length === 0 && !busy ? (
                  <EmptyState>
                    <p className="m-0 max-w-sm">
                      {t(
                        "No invitations are loaded. Invite an existing Account by its exact username. The list never contains invitation passwords.",
                        "尚未加载邀请。可通过精确用户名邀请现有账号。列表不会包含邀请密码。",
                      )}
                    </p>
                  </EmptyState>
                ) : null}
              </div>
            ) : section === "settings" ? (
              <div className="flex flex-col gap-5">
                {setupContext ? (
                  <TeamSetupChecklist
                    hidden={hiddenSetup[setupContext] ?? []}
                    onChange={(steps) =>
                      setHiddenSetup((current) => ({ ...current, [setupContext]: steps }))
                    }
                    onInvite={() => void navigate("invitations")}
                    disabled={disabled || Boolean(pending.current)}
                  />
                ) : null}

                {profile && settingsCurrent ? (
                  <MemberLinkPanel
                    key={`${team.id}:${team.data.membership.id}:${profile.id}:${api.transport.sessionGeneration}`}
                    api={api}
                    organization={team.id}
                    membership={team.data.membership.id}
                    teamName={team.data.name}
                    username={username}
                    disabled={
                      busy ||
                      issuerBusy ||
                      session.busy ||
                      Boolean(pending.current)
                    }
                    handle={linkHandle}
                    onBusy={setLinkBusy}
                  />
                ) : null}

                <Card>
                  <CardHeader>
                    <CardTitle as="h2">{t("Team identity", "团队基本设置")}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form
                      key={`${team.id}:${team.etag}:${needsRefresh}`}
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (settingsDisabled || pending.current) return;
                        const name = String(
                          new FormData(event.currentTarget).get("name"),
                        );
                        void run(
                          () => mutateResource("settings", async () => {
                            const current = await api.rename(team, name);
                            if (!mounted.current) return;
                            setTeam(current);
                            setTeams((items) => items.map((item) => item.id === current.id ? current : item));
                          }),
                          t("Team name saved.", "团队名称已保存。"),
                        );
                      }}
                    >
                      <FieldGroup>
                        <FormField label={t("Team name", "团队名称")}>
                          <Input
                            name="name"
                            defaultValue={team.data.name}
                            required
                            maxLength={128}
                            disabled={settingsDisabled}
                          />
                        </FormField>
                        <p className="m-0 text-xs text-muted-foreground">
                          {t(
                            "Use up to 128 UTF-8 bytes. If the name changed or a save is unconfirmed, refresh and review the current name before editing again.",
                            "名称最多为 128 个 UTF-8 字节。如果名称已变更或保存结果未确认，请先刷新并核对当前名称，再次编辑。",
                          )}
                        </p>
                        <div>
                          <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            disabled={settingsDisabled}
                          >
                            {t("Save name", "保存名称")}
                          </Button>
                        </div>
                      </FieldGroup>
                    </form>
                  </CardContent>
                </Card>

                {setupContext ? (
                  <IssuerDraftPanel
                    key={setupContext}
                    api={api}
                    organization={team.id}
                    teamName={team.data.name}
                    disabled={
                      busy ||
                      linkBusy ||
                      session.busy ||
                      Boolean(pending.current)
                    }
                    manageConnection={owner}
                    handle={issuerHandle}
                    onBusy={setIssuerBusy}
                  />
                ) : null}

                <div className="grid gap-4 md:grid-cols-2">
                  <Card className="border-attention/40">
                    <CardHeader>
                      <CardTitle as="h2" className="text-attention">
                        {t("Leave this team", "离开此团队")}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3">
                      <p className="m-0 text-xs leading-relaxed text-muted-foreground">
                        {t(
                          "Your Personal data and other teams are retained. The final active Owner cannot leave.",
                          "个人数据及其他团队将保留。最后一名有效所有者不能离开。",
                        )}
                      </p>
                      <div>
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={settingsDisabled}
                          onClick={() =>
                            void (async () => {
                              if (pending.current) return;
                              const login = reviewedSettingsTeam?.login;
                              if (!(await guardLeave())) return;
                              if (
                                await confirm(
                                  t(
                                    `Leave ${team.data.name}? Personal data, other teams and existing copies remain.\n\nThe team withdraws your Grants, stops issuing certificates to you and adds your unexpired certificates to its key revocation list (KRL).`,
                                    `要离开团队“${team.data.name}”吗？个人数据、其他团队及已有副本将保留。\n\n团队将撤回您的授权，停止向您签发证书，并将您未到期的证书加入团队密钥撤销列表（KRL）。`,
                                  ) + " " + restoreLimits + "\n\n" + sshAccess,
                                  t("Leave team", "离开团队"),
                                )
                              )
                                await run(
                                  async () => {
                                    await mutateResource("self", async () => {
                                      if (login !== api.transport.sessionGeneration)
                                        throw new RequestFailure("session_changed");
                                      await api.removeMember(team.id, {
                                        id: team.data.membership.id,
                                        etag: team.etag,
                                      });
                                    });
                                    if (!mounted.current || login !== api.transport.sessionGeneration) return;
                                    forgetMembership();
                                    await discover();
                                  },
                                  t("You left this team.", "您已离开此团队。"),
                                );
                            })()
                          }
                        >
                          {t("Leave team", "离开团队")}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-attention/40">
                    <CardHeader>
                      <CardTitle as="h2" className="text-attention">
                        {t("Dissolve this team", "解散此团队")}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3">
                      <p className="m-0 text-xs leading-relaxed text-muted-foreground">
                        {t(
                          "Owner only. Team memberships, invitations and team access end. Accounts, Personal data, other teams and required audit evidence remain. Remove installed host trust separately.",
                          "仅所有者可以操作。团队成员资格、邀请及团队访问将结束。账号、个人数据、其他团队及必要审计证据将保留。已安装的主机信任需要单独移除。",
                        )}
                      </p>
                      <div>
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={settingsDisabled || !owner}
                          onClick={() =>
                            void (async () => {
                              if (!(await guardLeave())) return;
                              if (
                                !(await confirm(
                                  t(
                                    `Dissolve ${team.data.name} and end all memberships and team access? Personal data and other teams remain.\n\nThe team stops issuing certificates and revokes all unexpired ones. Its key revocation list (KRL) becomes unavailable for download. Remove trust in this CA on each Host.`,
                                    `要解散团队“${team.data.name}”并结束所有成员资格及团队访问吗？个人数据及其他团队将保留。\n\n团队将停止签发证书并撤销所有未到期的证书。解散后将无法下载团队密钥撤销列表（KRL）。请在每台主机上移除对此 CA 的信任。`,
                                  ) + "\n\n" + sshAccess,
                                  t("Dissolve team", "解散团队"),
                                ))
                              )
                                return;
                              const original = team;
                              const key = operationId();
                              await run(
                                () => mutateResource("settings", () =>
                                  receipt(
                                    t(`Dissolve ${original.data.name}`, `解散团队“${original.data.name}”`),
                                    original.id,
                                    async () => {
                                      await api.dissolve(original, key);
                                      if (!mounted.current) return;
                                      clearReceipt();
                                      forgetMembership();
                                      await discover();
                                    },
                                    forgetMembership,
                                  ),
                                ),
                                t(
                                  "Team dissolution confirmed. Personal data and other teams were retained.",
                                  "团队解散已确认。个人数据及其他团队已保留。",
                                ),
                              );
                            })()
                          }
                        >
                          {t("Dissolve team", "解散团队")}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>
            ) : section === "hosts" ? (
              <div className="flex flex-col gap-4">
                <HostsWorkspace
                  key={team.id}
                  hosts={catalog.hosts}
                  logins={catalog["access-profiles"]}
                  hostGroups={catalog["host-groups"]}
                  routes={catalog.routes}
                  busy={busy}
                  disabled={disabled || Boolean(pending.current) || needsRefresh}
                  onEdit={(host) => void prepareEditor("hosts", { original: host })}
                  onCreateLogin={(loginHostId) =>
                    void prepareEditor("access-profiles", { loginHostId })
                  }
                  onDelete={(host) => void deleteResource("hosts", host)}
                />
                <details className="max-w-prose text-xs leading-relaxed text-muted-foreground">
                  <summary className="w-fit cursor-pointer py-2 font-medium hover:text-foreground">
                    {t("How to set up SSH access", "如何配置 SSH 访问")}
                  </summary>
                  <p className="m-0">
                    {t(
                      "Create a Host, add a Login with the remote username and a Direct connection, then select it as the Host's default Login. Grant visibility and connection permission separately in Access rules.",
                      "创建主机后，添加包含远程用户名及直连方式的登录配置，再将其设为主机默认登录配置。请在访问规则中分别授予可见及连接权限。",
                    )}
                  </p>
                </details>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <p className="m-0 text-sm text-muted-foreground">
                  {section === "policies"
                    ? t(
                        "Visibility and connection are separate. Simple rules use the shared Rust generator; Advanced source uses the same server schema and authorization. Cached roles never grant access.",
                        "可见与连接权限彼此独立。简单规则由共享 Rust 生成器生成，高级源码使用相同的服务器模式及授权。缓存角色不会授予访问权限。",
                      )
                    : t(
                        "Each resource and dependency is checked against the current team and its own visibility permission. References do not grant access to a hidden dependency.",
                        "每个资源及依赖对象都会单独检查所属团队与当前可见权限。引用不会授予隐藏依赖对象的访问权限。",
                      )}
                </p>

                <div className="ui-surface flex flex-col divide-y divide-border empty:hidden">
                  {sectionItems.map((item) => (
                    <article
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-inset/40 sm:gap-4"
                    >
                      <div className="flex min-w-0 grow basis-64 items-center gap-3">
                        <HostEgg seed={item.id} size="1.5rem" />
                        <div className="min-w-0">
                          <h2 className="m-0 text-sm font-medium wrap-anywhere text-foreground">
                            {resourceName(item)}
                          </h2>
                          {section === "access-profiles" ? (
                            <p className="select-text mt-0.5 mb-0 font-mono text-xs wrap-anywhere whitespace-break-spaces text-muted-foreground">
                              {String(
                                (
                                  item.data as ResourcesByKind["access-profiles"]["data"]
                                ).fields.username,
                              )}{" "}
                              · {t("Route", "路由")}:{" "}
                              {(() => {
                                const route = (
                                  item.data as ResourcesByKind["access-profiles"]["data"]
                                ).fields.route;
                                if (route === undefined || route === 0)
                                  return t("Direct", "直连");
                                const selectedRoute = catalog.routes.find(
                                  (candidate) => candidate.id === route,
                                );
                                return selectedRoute
                                  ? resourceName(selectedRoute)
                                  : `${t("Not in this loaded view", "当前列表中不可见")} · ${route}`;
                              })()}
                            </p>
                          ) : null}
                          {section === "policies" ? (
                            <div className="mt-1">
                              <Badge
                                variant={
                                  (
                                    item.data as ResourcesByKind["policies"]["data"]
                                  ).enabled
                                    ? "primary"
                                    : "outline"
                                }
                              >
                                {(
                                  item.data as ResourcesByKind["policies"]["data"]
                                ).enabled
                                  ? t("Enabled", "已启用")
                                  : t("Disabled", "已禁用")}
                              </Badge>
                            </div>
                          ) : null}
                          {section === "groups" ? (
                            <p className="mt-0.5 mb-0 text-xs text-muted-foreground">
                              {(item.data as ResourcesByKind["groups"]["data"])
                                .source === "local"
                                ? t("Local group", "本地成员组")
                                : t(
                                    "Identity provider group",
                                    "身份提供商成员组",
                                  )}
                            </p>
                          ) : null}
                          <p className="select-text mt-0.5 mb-0 font-mono text-[0.6875rem] wrap-anywhere text-muted-foreground">
                            {item.id}
                          </p>
                        </div>
                      </div>

                      <div className="ml-auto flex flex-wrap gap-2 max-sm:[&_button]:h-9">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={
                            disabled ||
                            Boolean(pending.current) ||
                            needsRefresh ||
                            (section === "groups" &&
                              (item.data as ResourcesByKind["groups"]["data"])
                                .source === "IdP")
                          }
                          onClick={() =>
                            void prepareEditor(section as CollectionKind, { original: item })
                          }
                        >
                          {section === "policies"
                            ? t("Advanced editor", "高级编辑器")
                            : t("Edit", "编辑")}
                        </Button>
                        <Button
                          variant="ghost"
                          className="text-attention hover:bg-attention/10"
                          size="sm"
                          disabled={
                            disabled ||
                            Boolean(pending.current) ||
                            needsRefresh ||
                            (section === "groups" &&
                              (item.data as ResourcesByKind["groups"]["data"])
                                .source === "IdP")
                          }
                          onClick={() => void deleteResource(section as CollectionKind, item)}
                        >
                          {t("Delete", "删除")}
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>

                {sectionItems.length === 0 && !busy ? (
                  <EmptyState>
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
                ) : null}
              </div>
            )}

            {next &&
            !editor &&
            !memberEdit &&
            !createTeam &&
            section !== "join" &&
            section !== "audit" &&
            section !== "requests" &&
            section !== "snippets" &&
            section !== "settings" ? (
              <div>
                <Button
                  variant="secondary"
                  disabled={disabled}
                  onClick={() => void run(() => load(section, team, true))}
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
          </div>
        </main>
      </div>
      {dialog}
    </div>
  );
}
