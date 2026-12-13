// SPDX-License-Identifier: Apache-2.0
// Development-only preview transport (`?demo=1` when `import.meta.env.DEV` is true).
// Tree-shaken completely out of production `dist/` bundles.
import type {
  AccessRequestDecisionRequest,
  AccessRequestResource,
  GrantCreateRequest,
  GrantResource,
  InventoryImportRequest,
  InventoryImportResult,
  TeamMemberUpdateRequest,
} from "./protocol/generated/api";
import { grantFields } from "./protocol/grants";
import {
  type AccountTransport,
  type ApiResponse,
  type Method,
  operationId,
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
  memStaging: "0194b1a0-0012-7000-8000-000000000203",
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
        id: IDS.memStaging,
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

  const grants: GrantResource[] = [
    item(IDS.grant1, {
      membership: IDS.memBob,
      host: IDS.host1,
      remote_user: "ops",
      valid_from: nowIso,
      valid_until: futureIso,
    }),
  ];

  let grantRevision = 1;
  const grantReceipts = new Map<string, GrantResource>();
  const requestStart = Date.now();
  const reqExpiresIso = new Date(requestStart + 86_400_000).toISOString();
  const requests: AccessRequestResource[] = [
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

  for (const request of requests) {
    request.created_at = request.updated_at = new Date(requestStart).toISOString();
  }
  const decisionReceipts = new Map<string, { binding: string; result: AccessRequestResource }>();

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
  const stagingSnippets: typeof collections[string] = [];
  const importReceipts = new Map<string, { body: string; result: InventoryImportResult }>();
  const resourceReceipts = new Map<string, { binding: string; result: ApiResponse }>();
  let resourceRevision = 1;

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
        if (!org) throw new RequestFailure("organization.not_found", 404);
        if (method === "GET") return wrap(org, org.etag);
        if (method === "PATCH" && options?.body && typeof options.body === "object") {
          if (!org.data.membership.roles.some((role) => role === "owner" || role === "administrator"))
            throw new RequestFailure("policy.denied", 403);
          if (options.etag !== org.etag)
            throw new RequestFailure("organization.precondition_failed", 412);
          const nextName = (options.body as { data?: { name?: string } }).data?.name;
          if (nextName) {
            if (org.data.name !== nextName) {
              org.data.name = nextName;
              org.etag = `"v${++resourceRevision}"`;
            }
            return wrap(org, org.etag);
          }
        }
      }

      if (rest === "/inventory/imports" && method === "POST") {
        if (orgId !== IDS.org1 || !options?.key) throw new RequestFailure("policy.denied", 403);
        const body = JSON.stringify(options.body);
        const receipt = importReceipts.get(options.key);
        if (receipt) {
          if (receipt.body !== body) throw new RequestFailure("organization.conflict", 409);
          return wrap(receipt.result, null);
        }
        const { rows } = options.body as InventoryImportRequest;
        const ids = new Set([...hosts, ...accessProfiles].map(({ id }) => id));
        for (const row of rows) {
          for (const id of [row.host_id, row.access_profile_id]) {
            if (ids.has(id)) throw new RequestFailure("organization.conflict", 409);
            ids.add(id);
          }
        }
        const result = {
          items: rows.map(({ host_id, access_profile_id }) => ({ host_id, access_profile_id })),
        };
        for (const row of rows) {
          collections.hosts!.push(inventoryItem(row.host_id, {
            name: row.name, address: row.address, port: row.port, default_profile: row.access_profile_id,
          }));
          collections["access-profiles"]!.push(inventoryItem(row.access_profile_id, {
            host: row.host_id, username: row.username, route: 0,
            ...(row.login_name === undefined ? {} : { name: row.login_name }),
          }));
        }
        for (const list of [hosts, accessProfiles]) list.sort((a, b) => a.id.localeCompare(b.id));
        importReceipts.set(options.key, { body, result });
        return wrap(result, null);
      }

      const collectionMatch = /^\/(hosts|host-groups|access-profiles|routes|snippets|groups|policies)(?:\/([^/]+))?$/.exec(rest);
      if (collectionMatch) {
        const kind = collectionMatch[1]!;
        const targetId = collectionMatch[2];
        const list = kind === "snippets" && orgId === IDS.org2
          ? stagingSnippets
          : collections[kind]!;
        if (!org || (kind !== "snippets" && orgId !== IDS.org1 && (targetId || method !== "GET")))
          throw new RequestFailure("organization.not_found", 404);
        if (targetId) {
          const current = list.find((entry) => entry.id === targetId);
          if (!current) throw new RequestFailure("organization.not_found", 404);
          if (method === "GET") return wrap(current, current.etag);
          if (options?.etag !== current.etag)
            throw new RequestFailure("organization.precondition_failed", 412);
        }
        if (method === "GET" && !targetId) {
          const cursor = query.get("cursor") ?? "";
          const available = orgId === IDS.org1 || kind === "snippets"
            ? list.filter(({ id }) => id > cursor)
            : [];
          const items = available.slice(0, 50);
          return wrap({ items, next_cursor: available.length > 50 ? items.at(-1)!.id : null });
        }
        if (method === "POST" && !targetId && options?.body) {
          if (!options.key) throw new RequestFailure("organization.invalid_request", 400);
          const binding = JSON.stringify([clean, options.body]);
          const receipt = resourceReceipts.get(options.key);
          if (receipt) {
            if (receipt.binding !== binding) throw new RequestFailure("organization.conflict", 409);
            return receipt.result;
          }
          const payload = options.body as { id: string; data: Record<string, unknown> };
          if (list.some((entry) => entry.id === payload.id))
            throw new RequestFailure("organization.conflict", 409);
          const created = item(
            payload.id,
            kind === "groups" ? { ...payload.data, source: "local" }
              : kind === "policies" ? payload.data
              : { schema: 1, fields: (payload.data as { fields: Record<string, unknown> }).fields },
          );
          list.push(created);
          list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
          const result = wrap(created, created.etag);
          resourceReceipts.set(options.key, { binding, result });
          return result;
        }
        if (method === "PUT" && targetId && options?.body) {
          const idx = list.findIndex((entry) => entry.id === targetId);
          if (idx >= 0) {
            const payload = options.body as { data: Record<string, unknown> };
            const nextTag = `"v${++resourceRevision}"`;
            const updated = item(
              targetId,
              kind === "groups" ? { ...payload.data, source: "local" }
                : kind === "policies" ? payload.data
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

      const memberMatch = /^\/members(?:\/([^/]+))?$/.exec(rest);
      if (memberMatch) {
        if (!org) throw new RequestFailure("organization.not_found", 404);
        const id = memberMatch[1];
        const self = id === org.data.membership.id;
        if (orgId !== IDS.org1) {
          if (self && method === "DELETE" && options?.etag === org.etag) {
            orgs.splice(orgs.indexOf(org), 1);
            return wrap(null, null);
          }
          throw new RequestFailure("policy.denied", 403);
        }
        if (!id && method === "GET") return wrap({ items: members, next_cursor: null });
        const current = members.find((entry) => entry.id === id);
        if (!current) throw new RequestFailure("organization.not_found", 404);
        if (method === "GET") return wrap(current, current.etag);
        if (options?.etag !== current.etag && !(method === "DELETE" && self && options?.etag === org.etag))
          throw new RequestFailure("organization.precondition_failed", 412);
        const next = method === "DELETE"
          ? { ...current.data, status: "removed" }
          : { ...current.data, ...options?.body as TeamMemberUpdateRequest };
        if ((next.status !== "active" || !next.roles.includes("owner")) &&
          !members.some((m) => m !== current && m.data.status === "active" && m.data.roles.includes("owner")))
          throw new RequestFailure("organization.conflict", 409);
        if (current.data.status === "removed" && method !== "DELETE")
          throw new RequestFailure("organization.conflict", 409);
        current.data = next;
        current.etag = `"v${++resourceRevision}"`;
        if (self) {
          if (next.status !== "active") orgs.splice(orgs.indexOf(org), 1);
          else {
            org.data.membership.roles = [...next.roles];
            org.etag = current.etag;
          }
        }
        return method === "DELETE" ? wrap(null, null) : wrap(current, current.etag);
      }
      if (rest === "/invitations") {
        return wrap({ items: orgId === IDS.org1 ? invitations : [], next_cursor: null });
      }
      const grantMatch = /^\/grants(?:\/([^/]+))?$/.exec(rest);
      if (grantMatch) {
        const id = grantMatch[1];
        if (!id && method === "GET") {
          const cursor = query.get("cursor") ?? "";
          const available = orgId === IDS.org1 ? grants.filter((row) => row.id > cursor) : [];
          const items = available.slice(0, 50);
          return wrap({ items, next_cursor: available.length > 50 ? items.at(-1)!.id : null });
        }
        if (orgId !== IDS.org1) throw new RequestFailure("organization.not_found", 404);
        const current = grants.find((row) => row.id === id);
        if (id) {
          if (!current) throw new RequestFailure("organization.not_found", 404);
          if (method === "GET") return wrap(current, current.etag);
          if (options?.etag !== current.etag)
            throw new RequestFailure("organization.precondition_failed", 412);
          if (method === "DELETE") {
            grants.splice(grants.indexOf(current), 1);
            return wrap(undefined, null);
          }
        }
        const body = options?.body as GrantCreateRequest;
        const data = grantFields(body.data);
        if (!id && method === "POST" && options?.key) {
          const receipt = grantReceipts.get(options.key);
          if (receipt) {
            if (receipt.id !== body.id || JSON.stringify(receipt.data) !== JSON.stringify(data))
              throw new RequestFailure("organization.conflict", 409);
            return wrap(receipt, receipt.etag);
          }
          if (grants.some((row) => row.id === body.id))
            throw new RequestFailure("organization.conflict", 409);
        } else if (!current || method !== "PUT") {
          throw new RequestFailure("organization.conflict", 409);
        }
        if (!members.some((row) => row.id === data.membership && row.data.status === "active") ||
            !hosts.some((row) => row.id === data.host))
          throw new RequestFailure("organization.conflict", 409);
        const saved = item(id ?? body.id, { ...data }, `"v${++grantRevision}"`);
        if (current) grants[grants.indexOf(current)] = saved;
        else {
          grantReceipts.set(options!.key!, saved);
          grants.push(saved);
          grants.sort((left, right) => left.id.localeCompare(right.id));
        }
        return wrap(saved, saved.etag);
      }
      if (rest === "/access-requests") {
        const approvals = query.get("view") === "approvals";
        if (orgId !== IDS.org1) return wrap({ items: [], next_cursor: null });
        return wrap({
          items: requests.filter(({ data }) => approvals
            ? data.requester_account_id !== IDS.account && data.status === "pending"
            : data.requester_account_id === IDS.account),
          next_cursor: null,
        });
      }
      const requestMatch = /^\/access-requests\/([^/]+)(?:\/(decisions|cancel))?$/.exec(rest);
      if (requestMatch) {
        const current = requests.find((row) => row.id === requestMatch[1]);
        if (orgId !== IDS.org1 || !current)
          throw new RequestFailure("organization.not_found", 404);
        if (method === "GET" && !requestMatch[2]) return wrap(current, current.etag);
        const cancel = requestMatch[2] === "cancel";
        if (method !== "POST" || !options?.key || !requestMatch[2] ||
            cancel !== (current.data.requester_account_id === IDS.account))
          throw new RequestFailure("policy.denied", 403);
        const binding = JSON.stringify([path, options.etag, options.body]);
        const prior = decisionReceipts.get(options.key);
        if (prior) {
          if (prior.binding !== binding) throw new RequestFailure("organization.conflict", 409);
          return wrap(prior.result, prior.result.etag);
        }
        if (current.etag !== options.etag)
          throw new RequestFailure("organization.precondition_failed", 412);
        const now = Date.now();
        if (current.data.status !== "pending" || now >= Date.parse(current.data.expires_at))
          throw new RequestFailure("organization.conflict", 409);
        const decision = cancel ? null : (options.body as AccessRequestDecisionRequest).decision;
        if (!cancel && decision !== "approve" && decision !== "deny")
          throw new RequestFailure("organization.invalid_request", 400);
        const decided_at = new Date(now).toISOString();
        const grant = decision === "approve" ? {
          id: operationId(),
          valid_from: decided_at.replace(/\.\d+Z$/, "Z"),
          valid_until: new Date(now + current.data.duration_seconds * 1000)
            .toISOString().replace(/\.\d+Z$/, "Z"),
        } : null;
        if (grant) {
          const { id, ...interval } = grant;
          grants.push(item(id, {
            membership: current.data.requester_membership_id,
            host: current.data.host,
            remote_user: current.data.remote_user,
            ...interval,
          }));
          grants.sort((left, right) => left.id.localeCompare(right.id));
        }
        const result: AccessRequestResource = {
          ...current,
          etag: '"v2"',
          updated_at: decided_at,
          data: {
            ...current.data,
            status: cancel ? "cancelled" : grant ? "approved" : "denied",
            decision: decision ? { outcome: decision, actor_account_id: IDS.account, decided_at } : null,
            grant,
          },
        };
        requests[requests.indexOf(current)] = result;
        decisionReceipts.set(options.key, { binding, result });
        return wrap(result, result.etag);
      }
      if (rest === "/audit-events") {
        if (orgId !== IDS.org1) throw new RequestFailure("policy.denied", 403);
        const clauses = query.get("filter")?.split(" and ") ?? [];
        const cursor = query.get("cursor");
        const limit = Number(query.get("limit") ?? 50);
        const matches = auditEvents.filter((event) =>
          (!cursor || BigInt(event.sequence) < BigInt(cursor)) &&
          clauses.every((clause) => {
            const [key, operator, quoted] = clause.split(" ");
            const value = quoted?.slice(1, -1);
            if (!value) return false;
            switch (key) {
              case "actor_account_id": return event.actor_account_id === value;
              case "event_class": return event.event_class === value;
              case "outcome": return event.outcome === value;
              case "resource": return `${event.resource.kind}:${event.resource.id}` === value;
              case "occurred_at":
                return operator === "ge"
                  ? Date.parse(event.occurred_at) >= Date.parse(value)
                  : Date.parse(event.occurred_at) < Date.parse(value);
              default: return false;
            }
          }),
        );
        const items = matches.slice(0, limit);
        return wrap({
          items,
          next_cursor: matches.length > limit ? items.at(-1)?.sequence : null,
        });
      }
      if (rest === "/audit-events/verify") {
        if (orgId !== IDS.org1) throw new RequestFailure("policy.denied", 403);
        const from_sequence = query.get("from_sequence") ?? "1";
        const to_sequence = query.get("to_sequence") ?? "2";
        const first = auditEvents.find((event) => event.sequence === from_sequence);
        const last = auditEvents.find((event) => event.sequence === to_sequence);
        if (!first || !last || BigInt(from_sequence) > BigInt(to_sequence))
          throw new RequestFailure("invalid_range", 400);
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
          previous_hash: first.previous_hash,
          head_hash: last.event_hash,
          checkpoint:
            fromN <= 2n && toN >= 2n
              ? {
                  sequence: "2",
                  head_hash: "b".repeat(64),
                  signed_at: nowIso,
                  signature: "A".repeat(86),
                }
              : null,
          uncheckpointed_from_sequence: toN === 2n ? null : from_sequence,
        });
      }
      if (rest === "/auth-connection-draft" || rest === "/auth-connection" || rest === "/auth-governance") {
        if (method === "GET") {
          throw new RequestFailure("organization.not_found", 404, false, false);
        }
      }
      if (rest === "/auth-link" || /^\/members\/([^/]+)\/auth-link$/.test(rest)) {
        const memberMatch = /^\/members\/([^/]+)\/auth-link$/.exec(rest);
        const membership_id = memberMatch ? memberMatch[1]! : org?.data.membership.id;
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
