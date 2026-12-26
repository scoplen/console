// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ResourceEditor } from "~/components/console/resource-editor";
import { TeamWorkspace } from "~/components/console/team-workspace";
import { createDemoWorkspace } from "~/lib/dev-demo";
import { LocaleProvider } from "~/lib/locale";
import { RequestFailure, TeamApi } from "~/lib/protocol/team";
import { AppearanceProvider } from "~/lib/theme";

afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const confirm = (name: string) =>
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));
const create = () => within(screen.getByRole("main")).getByRole("button", { name: "Create" });

async function mount() {
  const { api: other, username } = createDemoWorkspace();
  await other.profile();
  const team = (await other.organizations()).items[0]!.id;
  const host = (await other.list(team, "hosts")).items[0]!;
  const transport = { ...other.transport, request: vi.fn(other.transport.request) };
  const api = new TeamApi(transport);
  const shared = {
    invitations: { generate: vi.fn(), parse: vi.fn() },
    rules: { generate: vi.fn() },
    csv: { parse: vi.fn() },
    openssh: { parse: vi.fn() },
  };
  render(
    <AppearanceProvider>
      <LocaleProvider initial="en">
        <TeamWorkspace
          api={api}
          shared={shared}
          username={username}
          session={{ busy: false, expired: false, blocked: false, message: "" }}
          onLock={vi.fn()}
          onSignOut={vi.fn()}
        />
      </LocaleProvider>
    </AppearanceProvider>,
  );
  const selector = screen.getByRole("button", { name: /Current team/ });
  await waitFor(() => expect(selector.hasAttribute("disabled")).toBe(false));
  fireEvent.keyDown(selector, { key: "ArrowDown" });
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Enter" });
  await screen.findByRole("button", { name: "Edit prod-api-01" });
  return { transport, other, team, host, shared };
}

it("keeps the team selector outside the menu and restores focus on Escape", async () => {
  await mount();
  const menu = button("Menu");
  const panel = document.getElementById(menu.getAttribute("aria-controls")!)!;
  expect(panel.contains(screen.getByRole("button", { name: /Current team/ }))).toBe(false);
  expect(menu.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(menu);
  expect(menu.getAttribute("aria-expanded")).toBe("true");
  const settings = within(panel).getByRole("button", { name: "Team settings" });
  settings.focus();
  fireEvent.keyDown(settings, { key: "Escape" });
  expect(menu.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(menu);
  fireEvent.click(menu);
  click("Member groups");
  await screen.findByText("SRE On-Call");
  expect(menu.getAttribute("aria-expanded")).toBe("false");
});

it("moves through host details without losing keyboard focus or retaining the previous host", async () => {
  await mount();
  const hosts = within(screen.getByRole("list", { name: "Hosts" }));
  const first = hosts.getByRole("button", { name: /^prod-api-01/ });
  const second = hosts.getByRole("button", { name: /^db-replica-02/ });
  const details = () => screen.getByRole("complementary", { name: "Host details" });
  fireEvent.click(first);
  expect(document.activeElement).toBe(details());
  first.focus();
  fireEvent.keyDown(first, { key: "ArrowDown" });
  expect(document.activeElement).toBe(second);
  expect(details().textContent).toContain("db-replica-02");
  expect(details().textContent).not.toContain("prod-api-01");
  click("Close details");
  expect(document.activeElement).toBe(second);
  expect(screen.queryByRole("complementary", { name: "Host details" })).toBeNull();
});

it("dismisses optional setup steps only for the reviewed team and login", async () => {
  const { transport } = await mount();
  click("Team settings");
  await screen.findByLabelText("Auth instance issuer URL");
  const setup = screen.getByRole("region", { name: "Optional team setup" });
  await waitFor(() => expect(button("Hide checklist").hasAttribute("disabled")).toBe(false));
  const count = () => within(setup).queryAllByRole("listitem").length;
  expect(count()).toBe(3);
  click("Hide Plan host agent installation");
  expect(count()).toBe(2);
  expect(document.activeElement).toBe(button("Hide checklist"));
  click("Show all steps");
  expect(document.activeElement).toBe(button("Hide checklist"));
  expect(count()).toBe(3);
  click("Hide checklist");
  expect(count()).toBe(0);
  expect(button("Show checklist").getAttribute("aria-expanded")).toBe("false");
  click("Hosts");
  await screen.findByRole("button", { name: "Edit prod-api-01" });
  click("Team settings");
  await screen.findByLabelText("Auth instance issuer URL");
  expect(button("Show checklist")).toBeTruthy();
  await waitFor(() => expect(button("Refresh view").hasAttribute("disabled")).toBe(false));
  transport.sessionGeneration = (transport.sessionGeneration ?? 0) + 1;
  click("Refresh view");
  await screen.findByRole("button", { name: "Hide checklist" });
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
});

it("uses the existing settings and invitation routes and protects unsaved issuer input", async () => {
  const { transport } = await mount();
  click("Team settings");
  const input = await screen.findByLabelText("Auth instance issuer URL");
  await waitFor(() => expect(button("Set up EvenRel sign-in").hasAttribute("disabled")).toBe(false));
  click("Set up EvenRel sign-in");
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Connect EvenRel" }));
  fireEvent.change(input, { target: { value: "https://issuer.example" } });
  click("Invite teammates");
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(screen.getByDisplayValue("https://issuer.example")).toBe(input);
  click("Invite teammates");
  await screen.findByRole("dialog");
  click("Continue");
  await screen.findByText("carol");
  expect(screen.queryByText("Optional team setup")).toBeNull();
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
});

it("removes setup actions when a fresh membership no longer has an administrative role", async () => {
  const { transport, other, team } = await mount();
  const org = await other.organization(team);
  const membership = { ...org.data.membership, roles: ["member"] };
  click("Team settings");
  await screen.findByLabelText("Auth instance issuer URL");
  await waitFor(() => expect(button("Refresh view").hasAttribute("disabled")).toBe(false));
  transport.request.mockResolvedValueOnce({
    value: { ...org, data: { ...org.data, membership } },
    etag: org.etag,
  });
  click("Refresh view");
  await waitFor(() => expect(screen.queryByText("Optional team setup")).toBeNull());
  expect(screen.queryByText("Connect EvenRel")).toBeNull();
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
});

it("reviews the latest member and blocks a conflicting edit until an explicit refresh", async () => {
  const { transport, other, team } = await mount();
  const bob = (await other.members(team)).items[1]!;
  click("Members");
  await screen.findByRole("button", { name: "Edit bob" });
  const current = await other.updateMember(team, bob, { roles: ["approver"], status: "suspended" });
  click("Edit bob");
  expect(await screen.findByRole("button", { name: "Status Suspended" })).toBeTruthy();
  expect((screen.getByLabelText("Member") as HTMLInputElement).checked).toBe(false);
  expect(screen.queryByRole("button", { name: "Refresh view" })).toBeNull();
  await other.updateMember(team, current, { roles: ["member"], status: "active" });
  fireEvent.click(screen.getByLabelText("Member"));
  click("Save membership");
  await screen.findByText(/Choose Refresh view/);
  expect(screen.queryByRole("button", { name: /^Status / })).toBeNull();
  expect(screen.queryByRole("button", { name: "Edit bob" })).toBeNull();
  click("Refresh view");
  await screen.findByRole("button", { name: "Edit bob" });
  click("Edit bob");
  expect(await screen.findByRole("button", { name: "Status Active" })).toBeTruthy();
  const writes = transport.request.mock.calls.filter(([method]) => method === "PATCH");
  expect(writes).toHaveLength(1);
  expect(writes[0]![2]?.etag).toBe(current.etag);
});

it("distinguishes native suspension from reactivation before saving", async () => {
  const { transport } = await mount();
  click("Members");
  fireEvent.click(await screen.findByRole("button", { name: "Edit bob" }));
  const status = await screen.findByRole("button", { name: "Status Active" });
  fireEvent.keyDown(status, { key: "ArrowDown" });
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "End" });
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Enter" });
  expect(document.activeElement).toBe(button("Status Suspended"));
  const warning = screen.getByText(/withdraws this member’s Grants/);
  expect(warning.textContent).toMatch(/KRL.*RevokedKeys.*direct.*Gateway/);
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
  click("Save membership");
  await screen.findByText("Membership updated.");
  click("Edit bob");
  fireEvent.click(await screen.findByRole("button", { name: "Status Suspended" }));
  fireEvent.click(screen.getByRole("option", { name: "Active" }));
  expect(screen.getByText(/does not restore withdrawn Grants or revoked certificates/)).toBeTruthy();
  expect(transport.request.mock.calls.filter(([method]) => method === "PATCH")).toHaveLength(1);
});

it("requires review after a lost member removal without resubmitting or reactivating", async () => {
  const { transport } = await mount();
  click("Members");
  fireEvent.click(await screen.findByRole("button", { name: "Remove bob" }));
  const removal = await screen.findByText(/Remove bob from Core Infrastructure/);
  expect(removal.textContent).toMatch(/Grants.*KRL.*RevokedKeys.*direct.*Gateway/s);
  within(screen.getByRole("dialog")).getByRole("region").scrollTop = 120;
  click("Cancel");
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
  click("Remove bob");
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("region").scrollTop).toBe(0);
  const request = transport.request.getMockImplementation()!;
  transport.request.mockImplementationOnce(async (...args) => {
    await request(...args);
    throw new RequestFailure("response_lost", 0, true);
  });
  confirm("Remove member");
  await screen.findByText(/Choose Refresh view/);
  expect(screen.queryByRole("button", { name: "Remove bob" })).toBeNull();
  click("Refresh view");
  await screen.findByText("Removed");
  expect(button("Edit bob").hasAttribute("disabled")).toBe(true);
  expect(button("Remove bob").hasAttribute("disabled")).toBe(true);
  expect(transport.request.mock.calls.filter(([method]) => method === "DELETE")).toHaveLength(1);
});

it("rejects a changed login between member review and submission", async () => {
  const { transport } = await mount();
  click("Members");
  fireEvent.click(await screen.findByRole("button", { name: "Edit bob" }));
  await screen.findByRole("button", { name: "Status Active" });
  transport.sessionGeneration = (transport.sessionGeneration ?? 0) + 1;
  click("Save membership");
  await screen.findByText(/Choose Refresh view/);
  expect(screen.queryByRole("button", { name: /^Status / })).toBeNull();
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
});

it.each(["Remove bob", "Leave team"])("drops a late %s response after the login changes", async (action) => {
  const { transport } = await mount();
  click(action === "Leave team" ? "Team settings" : "Members");
  const selected = await screen.findByRole("button", { name: action });
  await waitFor(() => expect(selected.hasAttribute("disabled")).toBe(false));
  fireEvent.click(selected);
  await screen.findByRole("dialog");
  transport.request.mockImplementationOnce(async () => {
    transport.sessionGeneration = (transport.sessionGeneration ?? 0) + 1;
    return { value: undefined, etag: null };
  });
  confirm(action === "Leave team" ? "Leave team" : "Remove member");
  await screen.findByText(/session could not be verified/);
  expect(screen.queryByText("Member removed from this team.")).toBeNull();
  expect(screen.queryByText("You left this team.")).toBeNull();
  expect(screen.queryByRole("button", { name: action })).toBeNull();
  expect(transport.request.mock.calls.filter(([method]) => method === "DELETE")).toHaveLength(1);
});

it("uses the fresh caller role to block changing or assigning an Owner", async () => {
  const { transport, other, team } = await mount();
  const org = await other.organization(team);
  const membership = { ...org.data.membership, roles: ["administrator"] };
  transport.request.mockResolvedValueOnce({
    value: { ...org, data: { ...org.data, membership } }, etag: org.etag,
  });
  click("Members");
  await screen.findByRole("button", { name: "Edit bob" });
  expect(button("Edit alice").hasAttribute("disabled")).toBe(true);
  expect(button("Remove alice").hasAttribute("disabled")).toBe(true);
  click("Edit bob");
  expect((await screen.findByLabelText("Owner") as HTMLInputElement).disabled).toBe(true);
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
});

it("clears the selected team and reloads memberships after changing the current caller", async () => {
  const { team, other } = await mount();
  const bob = (await other.members(team)).items[1]!;
  await other.updateMember(team, bob, { roles: ["owner"], status: "active" });
  click("Members");
  fireEvent.click(await screen.findByRole("button", { name: "Edit alice" }));
  fireEvent.click(await screen.findByLabelText("Owner"));
  click("Save membership");
  await screen.findByText("Membership updated.");
  expect(screen.queryByRole("button", { name: "Edit bob" })).toBeNull();
  const selector = screen.getByRole("button", { name: /Current team/ });
  fireEvent.keyDown(selector, { key: "ArrowDown" });
  expect(screen.getByRole("option", { name: /Core Infrastructure/ }).textContent).not.toContain("Owner");
});

it("uses the caller projection for self-leave and drops stale team access after a lost response", async () => {
  const { team, other, transport } = await mount();
  const org = await other.organization(team);
  const version = '"caller-projection"';
  transport.request.mockResolvedValueOnce({ value: { ...org, etag: version }, etag: version });
  click("Team settings");
  await screen.findByLabelText("Auth instance issuer URL");
  await waitFor(() => expect(button("Leave team").hasAttribute("disabled")).toBe(false));
  click("Leave team");
  expect((await screen.findByRole("dialog")).textContent).toMatch(/Grants.*KRL.*RevokedKeys.*direct.*Gateway/s);
  transport.request.mockRejectedValueOnce(new RequestFailure("response_lost", 0, true));
  confirm("Leave team");
  await screen.findByText(/outcome is unconfirmed/);
  expect(screen.queryByRole("button", { name: "Leave team" })).toBeNull();
  expect(screen.queryByLabelText("Auth instance issuer URL")).toBeNull();
  const selector = screen.getByRole("button", { name: /Current team/ });
  fireEvent.keyDown(selector, { key: "ArrowDown" });
  expect(screen.queryByRole("option", { name: /Core Infrastructure/ })).toBeNull();
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
  click("Refresh");
  await waitFor(() => expect(selector.hasAttribute("disabled")).toBe(false));
  fireEvent.keyDown(selector, { key: "ArrowDown" });
  expect(screen.getByRole("option", { name: /Core Infrastructure/ })).toBeTruthy();
  const writes = transport.request.mock.calls.filter(([method]) => method === "DELETE");
  expect(writes).toEqual([[
    "DELETE", `/api/v1/orgs/${team}/members/${org.data.membership.id}`,
    { success: 204, etag: version },
  ]]);
});

async function openSettings() {
  const fixture = await mount();
  click("Team settings");
  await screen.findByLabelText("Auth instance issuer URL");
  await waitFor(() => expect(button("Save name").hasAttribute("disabled")).toBe(false));
  return fixture;
}

it("requires a fresh team review after a conflicting or uncertain name change", async () => {
  const { team, other, transport } = await openSettings();
  const current = await other.organization(team);
  await other.rename(current, "Concurrent team");
  const rename = (value: string) => {
    fireEvent.change(screen.getByLabelText("Team name"), { target: { value } });
    click("Save name");
  };
  rename("Draft");
  await screen.findByText(/Choose Refresh view/);
  for (const name of ["Leave team", "Dissolve team", "Save name"])
    expect(button(name).hasAttribute("disabled")).toBe(true);
  click("Refresh view");
  await screen.findByDisplayValue("Concurrent team");
  const request = transport.request.getMockImplementation()!;
  transport.request.mockImplementationOnce(async (...args) => {
    await request(...args);
    throw new RequestFailure("response_lost", 0, true);
  });
  rename("Submitted");
  await screen.findByText(/Choose Refresh view/);
  expect(button("Save name").hasAttribute("disabled")).toBe(true);
  click("Refresh view");
  await screen.findByDisplayValue("Submitted");
  expect(screen.queryByText("Team name saved.")).toBeNull();
  expect(transport.request.mock.calls.filter(([method]) => method === "PATCH")).toHaveLength(2);
});

it("keeps a correctable invalid name local and saves a valid name with its reviewed version", async () => {
  const { transport, team, other } = await openSettings();
  fireEvent.change(screen.getByLabelText("Team name"), { target: { value: "界".repeat(43) } });
  click("Save name");
  await screen.findByText(/Enter a team name of 1 to 128 UTF-8 bytes/);
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
  fireEvent.change(screen.getByLabelText("Team name"), { target: { value: "Operations East" } });
  click("Save name");
  await screen.findByText("Team name saved.");
  expect(screen.getByRole("button", { name: /Current team/ }).textContent).toContain("Operations East");
  const saved = await other.organization(team);
  expect(saved.data.name).toBe("Operations East");
  click("Save name");
  await waitFor(() => expect(button("Save name").hasAttribute("disabled")).toBe(false));
  const writes = transport.request.mock.calls.filter(([method]) => method === "PATCH");
  expect(writes.map(([, , request]) => request?.etag)).toEqual(['"v1"', saved.etag]);
  expect((await other.organization(team)).etag).toBe(saved.etag);
});

it("rejects an expired login while confirming dissolution of the named team", async () => {
  const { transport } = await openSettings();
  click("Dissolve team");
  await screen.findByRole("dialog");
  transport.sessionGeneration = (transport.sessionGeneration ?? 0) + 1;
  confirm("Dissolve team");
  await screen.findByText(/session could not be verified/);
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
});

it("binds uncertain dissolution to the original team, validator and key across a later refusal", async () => {
  const { transport, team } = await openSettings();
  click("Dissolve team");
  const dissolution = await screen.findByRole("dialog");
  expect(dissolution.textContent).toMatch(/Core Infrastructure.*KRL.*download.*trust.*direct.*Gateway/s);
  click("Cancel");
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
  click("Dissolve team");
  await screen.findByRole("dialog");
  transport.request.mockRejectedValueOnce(new RequestFailure("response_lost", 0, true));
  confirm("Dissolve team");
  await screen.findByText("Original operation retained");
  transport.request.mockRejectedValueOnce(new RequestFailure("policy.denied", 403));
  click("Confirm original operation");
  await screen.findByText(/policy.denied/);
  transport.request.mockResolvedValueOnce({
    value: { organization_id: team, dissolved_at: "2026-12-11T16:00:00Z" }, etag: null,
  });
  click("Confirm original operation");
  await screen.findByText("Original operation confirmed.");
  expect(screen.queryByRole("button", { name: "Leave team" })).toBeNull();
  const writes = transport.request.mock.calls.filter(([method]) => method === "POST");
  expect(writes).toHaveLength(3);
  expect(writes[0]![1]).toBe(`/api/v1/orgs/${team}/dissolve`);
  expect(writes[0]![2]).toMatchObject({
    etag: '"v1"', body: { organization_id: team }, key: expect.any(String),
  });
  expect(writes[0]).toEqual(writes[1]);
  expect(writes[0]).toEqual(writes[2]);
});

it("drops the selected membership when dissolution confirmation is discarded", async () => {
  const { transport } = await openSettings();
  click("Dissolve team");
  await screen.findByRole("dialog");
  transport.request.mockRejectedValueOnce(new RequestFailure("response_lost", 0, true));
  confirm("Dissolve team");
  await screen.findByText("Original operation retained");
  click("Discard after review");
  await screen.findByRole("dialog");
  click("Continue");
  await waitFor(() => expect(screen.queryByText("Original operation retained")).toBeNull());
  expect(screen.queryByRole("button", { name: "Leave team" })).toBeNull();
  expect(transport.request.mock.calls.filter(([method]) => method === "POST")).toHaveLength(1);
});

it("does not offer leave or dissolution after the current team read is refused", async () => {
  const { transport } = await mount();
  transport.request.mockRejectedValueOnce(new RequestFailure("policy.denied", 403));
  click("Team settings");
  await screen.findByText(/policy.denied/);
  for (const name of ["Leave team", "Dissolve team", "Save name"])
    expect(button(name).hasAttribute("disabled")).toBe(true);
  expect(screen.queryByLabelText("Auth instance issuer URL")).toBeNull();
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
});

it("opens the currently reviewed Host and requires a fresh view after a conflicting save", async () => {
  const { transport, other, team, host } = await mount();
  const current = await other.save(team, "hosts", { ...host.data.fields, notes: "New notes" }, host);
  click("Edit prod-api-01");
  await screen.findByDisplayValue("New notes");
  expect(transport.request.mock.calls.some(([method, path]) =>
    method === "GET" && path.endsWith(`/hosts/${host.id}`))).toBe(true);
  await other.save(team, "hosts", { ...current.data.fields, notes: "Concurrent edit" }, current);
  click("Save");
  await screen.findByText(/Choose Refresh view/);
  expect(screen.queryByText("Edit resource")).toBeNull();
  expect(create().hasAttribute("disabled")).toBe(true);
  click("Refresh view");
  await screen.findByRole("button", { name: "Edit prod-api-01" });
  click("Edit prod-api-01");
  await screen.findByDisplayValue("Concurrent edit");
  const writes = transport.request.mock.calls.filter(([method]) => method === "PUT");
  expect(writes).toHaveLength(1);
  expect(writes[0]![2]?.etag).toBe(current.etag);
});

it("does not open stale data when permission to read the selected item has been removed", async () => {
  const { transport, host } = await mount();
  const request = transport.request.getMockImplementation()!;
  transport.request.mockImplementation(async (...args) => {
    if (args[1].endsWith(`/hosts/${host.id}`)) throw new RequestFailure("policy.denied", 403);
    return request(...args);
  });
  click("Edit prod-api-01");
  await screen.findByText(/Choose Refresh view/);
  expect(screen.queryByText("Edit resource")).toBeNull();
  expect(screen.queryByText("prod-api-01")).toBeNull();
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
});

it("requires an inventory read after a lost delete and never repeats it", async () => {
  const { transport } = await mount();
  click("Delete edge-canary-01");
  await screen.findByRole("dialog");
  const request = transport.request.getMockImplementation()!;
  transport.request.mockImplementationOnce(async (...args) => {
    await request(...args);
    throw new RequestFailure("response_lost", 0, true);
  });
  click("Delete resource");
  await screen.findByText(/Choose Refresh view/);
  expect(create().hasAttribute("disabled")).toBe(true);
  click("Refresh view");
  await screen.findByText("prod-api-01");
  expect(screen.queryByText("edge-canary-01")).toBeNull();
  expect(transport.request.mock.calls.filter(([method]) => method === "DELETE")).toHaveLength(1);
});

it("keeps a lost creation bound to its login, distinguishing a definite first refusal", async () => {
  const { transport } = await mount();
  fireEvent.click(create());
  await screen.findByText("New resource");
  fireEvent.change(screen.getByLabelText("Host name"), { target: { value: "Review" } });
  fireEvent.change(screen.getByLabelText("Address"), { target: { value: "example.com" } });
  transport.request.mockRejectedValueOnce(new RequestFailure("policy.denied", 403));
  click("Save");
  await screen.findByRole("alert");
  expect(screen.queryByText("Original operation retained")).toBeNull();
  transport.request.mockRejectedValueOnce(new RequestFailure("response_lost", 0, true));
  click("Save");
  await screen.findByText("Original operation retained");
  transport.request.mockRejectedValueOnce(new RequestFailure("policy.denied", 403));
  click("Confirm original operation");
  await screen.findByText(/policy.denied/);
  expect(screen.getByText("Original operation retained")).toBeTruthy();
  transport.sessionGeneration = (transport.sessionGeneration ?? 0) + 1;
  click("Confirm original operation");
  await screen.findByText(/session could not be verified/);
  const posts = transport.request.mock.calls.filter(([method]) => method === "POST");
  expect(posts).toHaveLength(3);
  expect(posts[1]).toEqual(posts[2]);
});

it("clears the previous team's draft and inventory after creating another team", async () => {
  const { transport, other } = await mount();
  const newTeam = (await other.organizations()).items[1]!;
  click("Edit prod-api-01");
  await screen.findByText("Edit resource");
  click("Create");
  const input = await screen.findByLabelText("Team name");
  fireEvent.change(input, { target: { value: newTeam.data.name } });
  transport.request.mockResolvedValueOnce({ value: newTeam, etag: newTeam.etag });
  click("Create team");
  await screen.findByText(/Team created/);
  expect(screen.queryByText("Edit resource")).toBeNull();
  expect(screen.queryByDisplayValue("prod-api-01")).toBeNull();
  expect(screen.getByText("No resources loaded")).toBeTruthy();
});

it("requires a fresh inventory after discarding confirmation of a lost create", async () => {
  const { transport } = await mount();
  fireEvent.click(create());
  await screen.findByText("New resource");
  fireEvent.change(screen.getByLabelText("Host name"), { target: { value: "Reconcile" } });
  fireEvent.change(screen.getByLabelText("Address"), { target: { value: "example.com" } });
  const request = transport.request.getMockImplementation()!;
  transport.request.mockImplementationOnce(async (...args) => {
    await request(...args);
    throw new RequestFailure("response_lost", 0, true);
  });
  click("Save");
  await screen.findByText("Original operation retained");
  click("Discard after review");
  await screen.findByRole("dialog");
  click("Continue");
  await screen.findByText(/Choose Refresh view/);
  expect(screen.queryByText("New resource")).toBeNull();
  expect(create().hasAttribute("disabled")).toBe(true);
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  click("Refresh view");
  await screen.findByText("Reconcile");
  expect(transport.request.mock.calls.filter(([method]) => method === "POST")).toHaveLength(1);
});

it("preselects the reviewed Host and preserves the exact Direct Login for default selection", async () => {
  const { transport, host, team, other } = await mount();
  fireEvent.click(screen.getByRole("button", { name: /^prod-api-01/ }));
  click("Add Login");
  const selected = await screen.findByRole("button", { name: "Host prod-api-01" });
  expect(new FormData(selected.closest("form")!).get("host")).toBe(host.id);
  expect(transport.request.mock.calls.some(([method, path]) =>
    method === "GET" && path.endsWith(`/hosts/${host.id}`))).toBe(true);
  fireEvent.change(screen.getByLabelText("Remote username"), { target: { value: " ops  review " } });
  click("Save");
  await screen.findByText(/Resource saved/);
  const saved = (await other.list(team, "access-profiles")).items.find(
    ({ data }) => data.fields.username === " ops  review ",
  )!;
  expect(saved.data.fields).toMatchObject({ host: host.id, route: 0 });
  click("Edit prod-api-01");
  const picker = await screen.findByRole("button", { name: /^Default Login / });
  fireEvent.click(picker);
  fireEvent.click(screen.getByRole("option", { name: /ops review/ }));
  expect(new FormData(picker.closest("form")!).get("default_profile")).toBe(saved.id);
  click("Save");
  await screen.findByText(/Resource saved/);
  const revised = await other.readResource(team, "hosts", host.id);
  expect(revised.data.fields.default_profile).toBe(saved.id);
});

it("requires a Host before saving a Login and restores Direct after clearing a Route", async () => {
  const { transport, other, host, team } = await mount();
  click("Logins");
  await screen.findByText("ops-bastion");
  fireEvent.click(create());
  const selector = await screen.findByRole("button", { name: "Host Select a Host…" });
  fireEvent.change(screen.getByLabelText("Remote username"), { target: { value: "review" } });
  click("Save");
  expect(document.activeElement).toBe(selector);
  expect(selector.getAttribute("aria-invalid")).toBe("true");
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
  fireEvent.click(selector);
  fireEvent.click(screen.getByRole("option", { name: "prod-api-01" }));
  expect(selector.hasAttribute("aria-invalid")).toBe(false);
  click("Route Direct");
  fireEvent.click(screen.getByRole("option", { name: "ap-east-bastion" }));
  const route = (await other.list(team, "routes")).items[0]!;
  const form = selector.closest("form")!;
  expect(new FormData(form).get("route")).toBe(route.id);
  click("Route ap-east-bastion");
  fireEvent.click(screen.getByRole("option", { name: "Direct" }));
  expect(new FormData(form).get("route")).toBe("");
  click("Save");
  await screen.findByText(/Resource saved/);
  const saved = (await other.list(team, "access-profiles")).items.find(
    ({ data }) => data.fields.username === "review",
  );
  expect(saved?.data.fields).toMatchObject({ host: host.id, route: 0 });
});

it("preserves unloaded Host and Route references while locking and reloading the editor", async () => {
  const { api } = createDemoWorkspace();
  await api.profile();
  const team = (await api.organizations()).items[0]!.id;
  const login = (await api.list(team, "access-profiles")).items[0]!;
  const hosts = (await api.list(team, "hosts")).items;
  const routes = (await api.list(team, "routes")).items;
  const save = vi.fn();
  const editor = (disabled: boolean, loaded: boolean) => (
    <LocaleProvider initial="en">
      <ResourceEditor
        kind="access-profiles"
        original={login}
        inventory={{
          hosts: loaded ? hosts : [], routes: loaded ? routes : [],
          "host-groups": [], "access-profiles": [],
        }}
        members={[]}
        disabled={disabled}
        saving={false}
        onSave={save}
        onCancel={vi.fn()}
      />
    </LocaleProvider>
  );
  const view = render(editor(false, false));
  const host = button(`Host Not in this loaded view · ${login.data.fields.host}`);
  const route = button(`Route Not in this loaded view · ${login.data.fields.route}`);
  const form = host.closest("form")!;
  expect(new FormData(form).get("host")).toBe(login.data.fields.host);
  expect(new FormData(form).get("route")).toBe(login.data.fields.route);
  view.rerender(editor(true, false));
  expect(host.matches(":disabled")).toBe(true);
  expect(route.matches(":disabled")).toBe(true);
  expect(new FormData(form).has("host")).toBe(false);
  fireEvent.submit(form);
  expect(save).not.toHaveBeenCalled();
  view.rerender(editor(false, true));
  expect(button("Host prod-api-01")).toBe(host);
  expect(button("Route ap-east-bastion")).toBe(route);
  click("Save");
  expect(save).toHaveBeenCalledWith(login.data.fields);
});

it("keeps the selected route type and submits only its settings", async () => {
  const { other, team } = await mount();
  click("Routes");
  await screen.findByText("ap-east-bastion");
  fireEvent.click(create());
  const selector = await screen.findByRole("button", { name: "Route type SSH jump chain" });
  fireEvent.change(screen.getByLabelText("Route name"), { target: { value: "Ops proxy" } });
  fireEvent.click(selector);
  fireEvent.click(screen.getByRole("option", { name: "SOCKS5 proxy" }));
  expect(new FormData(selector.closest("form")!).get("kind")).toBe("2");
  expect(screen.queryByLabelText("Ordered jump Login IDs")).toBeNull();
  fireEvent.change(screen.getByLabelText("Proxy address (host:port)"), { target: { value: "proxy.example:1080" } });
  click("Save");
  await screen.findByText(/Resource saved/);
  const route = (await other.list(team, "routes")).items.find(({ data }) => data.fields.name === "Ops proxy");
  expect(route?.data.fields).toEqual({ name: "Ops proxy", kind: 2, proxy: "proxy.example:1080" });
});

it("does not offer a Login for a Host that disappeared after selection", async () => {
  const { host, team, other } = await mount();
  fireEvent.click(screen.getByRole("button", { name: /^prod-api-01/ }));
  await other.remove(team, "hosts", host);
  click("Add Login");
  await screen.findByText(/Choose Refresh view/);
  expect(screen.queryByLabelText("Remote username")).toBeNull();
  expect(screen.queryByText("prod-api-01")).toBeNull();
});

it("removes the reviewed invitation and password field when the link changes", async () => {
  const { transport, team, other, shared } = await mount();
  const invitation = (await other.invitations(team)).items[0]!;
  click("Join");
  const input = await screen.findByLabelText("Team invitation link");
  const link = `${transport.origin}/join-team#organization=${team}&invitation=${invitation.id}`;
  fireEvent.change(input, { target: { value: link } });
  transport.request.mockResolvedValueOnce({
    etag: invitation.etag,
    value: { ...invitation, data: { ...invitation.data, recipient_account_id: other.accountId } },
  });
  click("Review invitation");
  const field = await screen.findByLabelText("Separate invitation password");
  await waitFor(() => expect(document.activeElement).toBe(field));
  fireEvent.change(field, { target: { value: "A".repeat(8) } });
  fireEvent.change(input, { target: { value: link + "&extra=1" } });
  expect(screen.queryByLabelText("Separate invitation password")).toBeNull();
  click("Review invitation");
  await screen.findByText(/invitation link is invalid/);
  expect(screen.queryByRole("button", { name: "Accept this team invitation" })).toBeNull();
  expect(shared.invitations.parse).not.toHaveBeenCalled();
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
});

it("retains an uncertain invitation across refusal and never reveals a revoked invitation", async () => {
  const { transport, team, other, shared } = await mount();
  const invitation = (await other.invitations(team)).items[0]!;
  click("Invitations");
  await screen.findByText("carol");
  click("Invite by username");
  const recipient = await screen.findByLabelText("Recipient username");
  fireEvent.change(recipient, { target: { value: "carol" } });
  transport.request.mockRejectedValueOnce(new RequestFailure("response_lost", 0, true));
  click("Create addressed invitation");
  await screen.findByText(/original outcome is still unknown/);
  expect(screen.queryByText("Show separate password")).toBeNull();
  expect(button("Revoke").hasAttribute("disabled")).toBe(true);
  transport.request.mockRejectedValueOnce(new RequestFailure("policy.denied", 403));
  click("Confirm original operation");
  await screen.findByText(/policy.denied/);
  expect(screen.getByText(/original outcome is still unknown/)).toBeTruthy();
  transport.request.mockImplementationOnce(async (_, __, options) => ({
    etag: invitation.etag,
    value: {
      ...invitation,
      id: (options!.body as { invitation_id: string }).invitation_id,
      data: { ...invitation.data, status: "revoked" },
    },
  }));
  click("Confirm original operation");
  await screen.findByText(/Current status is Revoked/);
  expect(screen.queryByText("Show separate password")).toBeNull();
  expect(screen.queryByText("Copy password")).toBeNull();
  expect(shared.invitations.generate).toHaveBeenCalledTimes(1);
  const posts = transport.request.mock.calls.filter(([method]) => method === "POST");
  expect(posts).toHaveLength(3);
  expect(posts[0]).toEqual(posts[1]);
  expect(posts[1]).toEqual(posts[2]);
  click("Dismiss and clear this operation");
  await screen.findByRole("dialog");
  click("Continue");
  await screen.findByRole("button", { name: "Invite by username" });
  expect(button("Revoke").hasAttribute("disabled")).toBe(false);
});

it("requires invitation review after a lost revocation without repeating the request", async () => {
  const { transport } = await mount();
  click("Invitations");
  await screen.findByText("carol");
  click("Revoke");
  await screen.findByRole("dialog");
  transport.request.mockRejectedValueOnce(new RequestFailure("response_lost", 0, true));
  click("Continue");
  await screen.findByText(/Choose Refresh view/);
  expect(screen.queryByText("carol")).toBeNull();
  expect(button("Invite by username").hasAttribute("disabled")).toBe(true);
  click("Refresh view");
  await screen.findByText("carol");
  expect(button("Invite by username").hasAttribute("disabled")).toBe(false);
  expect(transport.request.mock.calls.filter(([method]) => method === "DELETE")).toHaveLength(1);
});
