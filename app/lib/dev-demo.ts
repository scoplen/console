// SPDX-License-Identifier: Apache-2.0
// Development-only preview transport (`?demo=1` when `import.meta.env.DEV` is true).
// Tree-shaken completely out of production `dist/` bundles.
import {
  type AccountTransport,
  type ApiResponse,
  type Method,
  RequestFailure,
  type RequestOptions,
  TeamApi,
} from "./protocol/team";

const IDS = {
  account: "0194b1a0-0000-7000-8000-000000000001",
  org1: "0194b1a0-0001-7000-8000-000000000101",
  org2: "0194b1a0-0002-7000-8000-000000000102",
  memAlice: "0194b1a0-0010-7000-8000-000000000201",
  memBob: "0194b1a0-0011-7000-8000-000000000202",
  host1: "0194b1a0-0100-7000-8000-000000000301",
  host2: "0194b1a0-0101-7000-8000-000000000302",
  host3: "0194b1a0-0102-7000-8000-000000000303",
  hgProd: "0194b1a0-0200-7000-8000-000000000401",
  login1: "0194b1a0-0300-7000-8000-000000000501",
  login2: "0194b1a0-0301-7000-8000-000000000502",
  route1: "0194b1a0-0400-7000-8000-000000000601",
  snippet1: "0194b1a0-0500-7000-8000-000000000701",
  group1: "0194b1a0-0600-7000-8000-000000000801",
  policy1: "0194b1a0-0700-7000-8000-000000000901",
  grant1: "0194b1a0-0800-7000-8000-000000001001",
  req1: "0194b1a0-0900-7000-8000-000000001101",
  req2: "0194b1a0-0901-7000-8000-000000001102",
  inv1: "0194b1a0-0a00-7000-8000-000000001201",
};

const nowIso = "2026-12-06T12:00:00Z";
const reqExpiresIso = "2026-12-07T12:00:00Z";
const futureIso = "2026-12-10T12:00:00Z";

function item<T>(id: string, data: T, etag = '"v1"') {
  return {
    id,
    etag,
    created_at: nowIso,
    updated_at: nowIso,
    data,
  };
}

function inventoryItem<T>(id: string, fields: T, etag = '"v1"') {
  return item(id, { schema: 1 as const, fields }, etag);
}

export function createDemoWorkspace(): { api: TeamApi; username: string } {
  const orgs = [
    item(IDS.org1, {
      name: "Core Infrastructure",
      membership: {
        id: IDS.memAlice,
        account_id: IDS.account,
        roles: ["owner", "administrator"],
      },
    }),
    item(IDS.org2, {
      name: "Staging Labs",
      membership: {
        id: IDS.memAlice,
        account_id: IDS.account,
        roles: ["member", "approver"],
      },
    }),
  ];

  const hosts = [
    inventoryItem(IDS.host1, {
      name: "prod-api-01",
      address: "10.24.0.14",
      port: 22,
      favorite: true,
      groups: { [IDS.hgProd]: true as const },
      default_profile: IDS.login1,
      tags: { env: "production", region: "ap-east-1" },
      notes: "Primary control-plane ingress node. Access via bastion jump.",
    }),
    inventoryItem(IDS.host2, {
      name: "db-replica-02",
      address: "10.24.4.88",
      port: 2222,
      favorite: false,
      groups: { [IDS.hgProd]: true as const },
      default_profile: IDS.login2,
      tags: { role: "postgres", tier: "critical" },
    }),
    inventoryItem(IDS.host3, {
      name: "edge-canary-01",
      address: "canary.internal.plystra.example",
      port: 22,
      favorite: false,
      groups: {},
    }),
  ];

  const hostGroups = [
    inventoryItem(IDS.hgProd, {
      name: "Production fleet",
      color: "#1f6f6b",
    }),
  ];

  const accessProfiles = [
    inventoryItem(IDS.login1, {
      name: "ops-bastion",
      host: IDS.host1,
      username: "ops",
      route: IDS.route1,
      agent_forwarding: false,
    }),
    inventoryItem(IDS.login2, {
      name: "db-readonly",
      host: IDS.host2,
      username: "pgreader",
      route: 0,
      agent_forwarding: false,
    }),
  ];

  const routes = [
    inventoryItem(IDS.route1, {
      name: "ap-east-bastion",
      kind: 1,
      hops: [IDS.login1],
    }),
  ];

  const snippets = [
    inventoryItem(IDS.snippet1, {
      name: "Check disk & systemd units",
      folder: "Diagnostics",
      template: "df -h && systemctl list-units --state=failed --unit={{service}}",
      variables: {
        service: { kind: 1, default: "spl-server.service" },
      },
      tags: { ops: true as const, readonly: true as const },
    }),
  ];

  const groups = [
    item(IDS.group1, {
      name: "SRE On-Call",
      source: "local",
      members: [IDS.memAlice, IDS.memBob],
    }),
  ];

  const policies = [
    item(IDS.policy1, {
      name: "Allow SRE production SSH",
      enabled: true,
      source: `permit (\n  principal in Scoplen::Group::"${IDS.group1}",\n  action == Scoplen::Action::"connect",\n  resource in Scoplen::HostGroup::"${IDS.hgProd}"\n) when {\n  context.remote_user == "ops"\n};`,
    }),
  ];

  const members = [
    item(IDS.memAlice, {
      organization_id: IDS.org1,
      account_id: IDS.account,
      username: "alice",
      roles: ["owner", "administrator"],
      status: "active",
    }),
    item(IDS.memBob, {
      organization_id: IDS.org1,
      account_id: "0194b1a0-0000-7000-8000-000000000002",
      username: "bob",
      roles: ["member", "approver"],
      status: "active",
    }),
  ];

  const grants = [
    item(IDS.grant1, {
      membership: IDS.memBob,
      host: IDS.host1,
      remote_user: "ops",
      valid_from: nowIso,
      valid_until: futureIso,
    }),
  ];

  const myRequests = [
    item(IDS.req1, {
      requester_account_id: IDS.account,
      requester_membership_id: IDS.memAlice,
      host: IDS.host2,
      remote_user: "pgreader",
      duration_seconds: 3600,
      reason: "Inspect WAL replication lag after failover drill",
      expires_at: reqExpiresIso,
      status: "pending",
      decision: null,
      grant: null,
    }),
  ];

  const approvalRequests = [
    item(IDS.req2, {
      requester_account_id: "0194b1a0-0000-7000-8000-000000000002",
      requester_membership_id: IDS.memBob,
      host: IDS.host1,
      remote_user: "ops",
      duration_seconds: 1800,
      reason: "Investigate p99 upstream TLS handshake latency",
      expires_at: reqExpiresIso,
      status: "pending",
      decision: null,
      grant: null,
    }),
  ];

  const invitations = [
    item(IDS.inv1, {
      organization_id: IDS.org1,
      organization_name: "Core Infrastructure",
      recipient_account_id: "0194b1a0-0000-7000-8000-000000000003",
      recipient_username: "carol",
      roles: ["member"],
      issuer_account_id: IDS.account,
      expires_at: futureIso,
      status: "pending",
      membership_id: null,
    }),
  ];

  const auditEvents = [
    {
      sequence: "2",
      occurred_at: nowIso,
      organization_id: IDS.org1,
      category: "scoplen",
      event_class: "organization.inventory_created",
      outcome: "success",
      actor_account_id: IDS.account,
      actor_device_id: null,
      actor_browser_family_id: "0194b1a0-ffff-7000-8000-000000000001",
      resource: { kind: "host", id: IDS.host1 },
      previous_hash: "a".repeat(64),
      event_hash: "b".repeat(64),
    },
    {
      sequence: "1",
      occurred_at: nowIso,
      organization_id: IDS.org1,
      category: "authorization",
      event_class: "organization.grant_created",
      outcome: "success",
      actor_account_id: IDS.account,
      actor_device_id: null,
      actor_browser_family_id: "0194b1a0-ffff-7000-8000-000000000001",
      resource: { kind: "grant", id: IDS.grant1 },
      previous_hash: "0".repeat(64),
      event_hash: "a".repeat(64),
    },
  ];

  const collections: Record<string, ReturnType<typeof item<Record<string, unknown>>>[]> = {
    hosts,
    "host-groups": hostGroups,
    "access-profiles": accessProfiles,
    routes,
    snippets,
    groups,
    policies,
  };

  const transport: AccountTransport = {
    origin: "https://demo.scoplen.internal",
    sessionGeneration: 1,
    async request(
      method: Method,
      path: string,
      options?: RequestOptions,
    ): Promise<ApiResponse> {
      const [clean, queryString = ""] = path.split("?");
      const query = new URLSearchParams(queryString);
      const wrap = (value: unknown, etag: string | null = '"v1"'): ApiResponse => ({
        value,
        etag,
      });

      if (clean === "/api/v1/accounts/me") {
        return wrap(item(IDS.account, { email: "alice@plystra.example" }));
      }
      if (clean === "/api/v1/orgs") {
        if (method === "GET") return wrap({ items: orgs, next_cursor: null });
      }
      const orgMatch = /^\/api\/v1\/orgs\/([^/]+)(.*)$/.exec(clean!);
      if (!orgMatch) {
        if (method === "GET") return wrap({ items: [], next_cursor: null });
        return wrap({});
      }
      const orgId = orgMatch[1]!;
      const rest = orgMatch[2] || "";
      const org = orgs.find((entry) => entry.id === orgId);

      if (rest === "") {
        if (method === "GET" && org) return wrap(org);
        if (method === "PATCH" && org && options?.body && typeof options.body === "object") {
          const nextName = (options.body as { data?: { name?: string } }).data?.name;
          if (nextName) {
            org.data.name = nextName;
            org.etag = '"v2"';
            return wrap(org, org.etag);
          }
        }
      }

      const collectionMatch = /^\/(hosts|host-groups|access-profiles|routes|snippets|groups|policies)(?:\/([^/]+))?$/.exec(rest);
      if (collectionMatch) {
        const kind = collectionMatch[1]!;
        const targetId = collectionMatch[2];
        const list = collections[kind]!;
        if (method === "GET" && !targetId) {
          return wrap({ items: orgId === IDS.org1 ? list : [], next_cursor: null });
        }
        if (method === "POST" && !targetId && options?.body) {
          const payload = options.body as { id: string; data: Record<string, unknown> };
          const created = item(
            payload.id,
            kind === "groups" || kind === "policies"
              ? payload.data
              : { schema: 1, fields: (payload.data as { fields: Record<string, unknown> }).fields },
          );
          list.push(created);
          list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
          return wrap(created, created.etag);
        }
        if (method === "PUT" && targetId && options?.body) {
          const idx = list.findIndex((entry) => entry.id === targetId);
          if (idx >= 0) {
            const payload = options.body as { data: Record<string, unknown> };
            const nextTag = `"v${idx + 2}"`;
            const updated = item(
              targetId,
              kind === "groups" || kind === "policies"
                ? payload.data
                : { schema: 1, fields: (payload.data as { fields: Record<string, unknown> }).fields },
              nextTag,
            );
            list[idx] = updated;
            return wrap(updated, updated.etag);
          }
        }
        if (method === "DELETE" && targetId) {
          const idx = list.findIndex((entry) => entry.id === targetId);
          if (idx >= 0) list.splice(idx, 1);
          return wrap(null, null);
        }
      }

      if (rest === "/members") {
        return wrap({ items: orgId === IDS.org1 ? members : [members[0]!], next_cursor: null });
      }
      if (rest === "/invitations") {
        return wrap({ items: orgId === IDS.org1 ? invitations : [], next_cursor: null });
      }
      if (rest === "/grants") {
        return wrap({ items: orgId === IDS.org1 ? grants : [], next_cursor: null });
      }
      if (rest === "/access-requests") {
        const view = query.get("view");
        if (orgId !== IDS.org1) return wrap({ items: [], next_cursor: null });
        return wrap({
          items: view === "approvals" ? approvalRequests : myRequests,
          next_cursor: null,
        });
      }
      if (rest === "/audit-events") {
        return wrap({ items: orgId === IDS.org1 ? auditEvents : [], next_cursor: null });
      }
      if (rest === "/audit-events/verify") {
        const from_sequence = query.get("from_sequence") ?? "1";
        const to_sequence = query.get("to_sequence") ?? "2";
        const fromN = BigInt(from_sequence);
        const toN = BigInt(to_sequence);
        const checked = toN - fromN + 1n;
        return wrap({
          organization_id: orgId,
          from_sequence,
          to_sequence,
          checked_events: String(checked),
          valid: true,
          failure_sequence: null,
          previous_hash: fromN === 1n ? "0".repeat(64) : "a".repeat(64),
          head_hash: "b".repeat(64),
          checkpoint:
            fromN <= 2n && toN >= 2n
              ? {
                  sequence: "2",
                  head_hash: "b".repeat(64),
                  signed_at: nowIso,
                  signature: "A".repeat(86),
                }
              : null,
          uncheckpointed_from_sequence: toN === 2n ? null : fromN <= 2n ? "3" : from_sequence,
        });
      }
      if (rest === "/auth-connection-draft" || rest === "/auth-connection") {
        if (method === "GET") {
          throw new RequestFailure("organization.not_found", 404, false, false);
        }
      }
      if (rest === "/auth-link" || /^\/members\/([^/]+)\/auth-link$/.test(rest)) {
        const memberMatch = /^\/members\/([^/]+)\/auth-link$/.exec(rest);
        const membership_id = memberMatch ? memberMatch[1]! : IDS.memAlice;
        return wrap(
          {
            organization_id: orgId,
            membership_id,
            link: null,
            ...(memberMatch ? {} : { connection: null }),
          },
          null,
        );
      }
      if (method === "GET") return wrap({ items: [], next_cursor: null });
      return wrap({});
    },
  };

  return { api: new TeamApi(transport), username: "alice" };
}
