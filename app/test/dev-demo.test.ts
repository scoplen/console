// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vitest";
import { createDemoWorkspace } from "~/lib/dev-demo";
import { AccessRequestApi } from "~/lib/protocol/access-requests";
import { AuditApi } from "~/lib/protocol/audit";
import { AuthConnectionActions } from "~/lib/protocol/auth-connection";
import { GrantApi } from "~/lib/protocol/grants";
import { IssuerDraftActions } from "~/lib/protocol/issuer-draft";
import { MemberLinkActions } from "~/lib/protocol/member-link";
import { SnippetActions } from "~/lib/protocol/snippets";

describe("createDemoWorkspace (?demo=1 transport)", () => {
  it("protects the last active Owner and permits self-leave with the current projection", async () => {
    const { api } = createDemoWorkspace();
    await api.profile();
    const [first, second] = (await api.organizations()).items;
    const [owner] = (await api.members(first!.id)).items;
    await expect(api.updateMember(first!.id, owner!, { roles: ["member"], status: "active" }))
      .rejects.toMatchObject({ status: 409 });
    await expect(api.removeMember(first!.id, owner!)).rejects.toMatchObject({ status: 409 });
    await expect(api.members(second!.id)).rejects.toMatchObject({ status: 403 });
    await api.removeMember(second!.id, { id: second!.data.membership.id, etag: second!.etag });
    expect((await api.organizations()).items).toEqual([first]);
  });

  it("checks Snippet team and edit versions in the preview", async () => {
    const { api } = createDemoWorkspace();
    const account = (await api.profile()).id;
    const [first, second] = (await api.organizations()).items;
    const primary = new SnippetActions(api, first!.id, account);
    const other = new SnippetActions(api, second!.id, account);
    const item = (await primary.list()).items[0]!;
    expect(await primary.read(item.id)).toEqual(item);
    await expect(other.read(item.id)).rejects.toMatchObject({ status: 404 });
    const created = await other.create({ name: "Release", template: "v1" });
    const revised = await other.replace(created, { name: "Release", template: "v2" });
    await expect(other.remove(created)).rejects.toMatchObject({ status: 412 });
    expect((await other.review()).items).toEqual([revised]);
    await other.remove(revised);
    expect((await other.list()).items).toEqual([]);
    expect((await primary.list()).items).toEqual([item]);
  });

  it("passes every protocol validator used by TeamWorkspace", async () => {
    const { api, username } = createDemoWorkspace();
    expect(username).toBe("alice");

    const profile = await api.profile();
    expect(profile.data.email).toBe("alice@plystra.example");

    const orgPage = await api.organizations();
    expect(orgPage.items.map((o) => o.data.name)).toEqual([
      "Core Infrastructure",
      "Staging Labs",
    ]);

    const orgId = orgPage.items[0]!.id;
    const org = await api.organization(orgId);
    expect(org.id).toBe(orgId);

    const [hosts, hostGroups, profiles, routes, snippets, groups, policies, members, invitations] =
      await Promise.all([
        api.list(orgId, "hosts"),
        api.list(orgId, "host-groups"),
        api.list(orgId, "access-profiles"),
        api.list(orgId, "routes"),
        api.list(orgId, "snippets"),
        api.list(orgId, "groups"),
        api.list(orgId, "policies"),
        api.members(orgId),
        api.invitations(orgId),
      ]);

    expect(hosts.items.map((h) => h.data.fields.name)).toEqual([
      "prod-api-01",
      "db-replica-02",
      "edge-canary-01",
    ]);
    expect(hostGroups.items).toHaveLength(1);
    expect(profiles.items).toHaveLength(2);
    expect(routes.items).toHaveLength(1);
    expect(snippets.items).toHaveLength(1);
    expect(groups.items).toHaveLength(1);
    expect(policies.items).toHaveLength(1);
    expect(members.items).toHaveLength(2);
    expect(invitations.items).toHaveLength(1);

    const grants = await new GrantApi(api.transport, orgId).list();
    expect(grants.items).toHaveLength(1);

    const reqApi = new AccessRequestApi(api.transport, orgId, api.accountId);
    const [mine, approvals] = await Promise.all([
      reqApi.list("mine"),
      reqApi.list("approvals"),
    ]);
    expect(mine.items).toHaveLength(1);
    expect(approvals.items).toHaveLength(1);

    const auditApi = new AuditApi(api.transport);
    const events = await auditApi.list(orgId);
    expect(events.items.map((e) => e.sequence)).toEqual(["2", "1"]);
    const verification = await auditApi.verify(orgId, {
      from_sequence: "1",
      to_sequence: "2",
    });
    expect(verification.valid).toBe(true);
    expect(verification.checked_events).toBe("2");

    const draft = new IssuerDraftActions(api, orgId);
    expect(await draft.read()).toBeNull();

    const connection = new AuthConnectionActions(api, orgId);
    await connection.readCurrent();
    expect(connection.current).toBeNull();
    await connection.readGovernance();
    expect(connection.governance).toBeNull();

    const selfLink = new MemberLinkActions(
      api,
      orgId,
      org.data.membership.id,
      false,
    );
    await selfLink.read();
    expect(selfLink.current?.link).toBeNull();
  });
});
