// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GrantPanel } from "~/components/console/grants-panel";
import { createDemoWorkspace } from "~/lib/dev-demo";
import { GrantApi } from "~/lib/protocol/grants";
import { RequestFailure, TeamApi, type ApiResponse } from "~/lib/protocol/team";

afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function mount() {
  const { api } = createDemoWorkspace();
  const transport = { ...api.transport, request: vi.fn(api.transport.request) };
  const teamApi = new TeamApi(transport);
  await teamApi.profile();
  const [first, second] = (await teamApi.organizations()).items;
  const handle = { current: null as { hasLocalWork(): boolean } | null };
  const onBusy = vi.fn();
  const panel = (organization: string) => (
    <GrantPanel teamApi={teamApi} organization={organization} disabled={false}
      handle={handle} onBusy={onBusy} />
  );
  const view = render(panel(first!.id));
  await screen.findByText("Expired");
  await waitFor(() => expect(button("Create Grant").hasAttribute("disabled")).toBe(false));
  return {
    transport, handle, onBusy,
    switchTeam: () => view.rerender(panel(second!.id)),
    otherClient: new GrantApi(api.transport, first!.id),
  };
}

async function prepareGrant() {
  click("Create Grant");
  const title = await screen.findByRole("heading", { name: "New Grant" });
  await waitFor(() => expect(document.activeElement).toBe(title));
  for (const name of ["Member Choose a current member", "Host Choose a Host"]) {
    fireEvent.keyDown(button(name), { key: "ArrowDown" });
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Enter" });
  }
  fill("Remote user", " Ops e\u0301 ");
  fireEvent.click(screen.getByLabelText("No expiry"));
  click("Review Grant");
  expect(document.activeElement).toBe(screen.getByText("Review connection permission"));
  const form = title.parentElement!.parentElement!.querySelector("form")!;
  return within(form).getByRole("button", { name: "Create Grant" });
}

it("reviews exact values and preserves the draft until explicit cancellation", async () => {
  const { handle, transport } = await mount();
  await prepareGrant();
  expect(handle.current?.hasLocalWork()).toBe(true);
  expect(screen.getByText("Ops é".normalize("NFD")).textContent).toBe(" Ops e\u0301 ");
  expect(button("Refresh Grants").hasAttribute("disabled")).toBe(true);
  expect(button("Withdraw").hasAttribute("disabled")).toBe(true);
  click("Back to edit");
  fireEvent.click(screen.getByLabelText("No expiry"));
  fill("Starts (UTC)", "2030-01-01T10:00:00Z");
  fill("Ends (UTC)", "2030-01-01T09:00:00Z");
  click("Review Grant");
  expect(screen.getByRole("alert").contains(document.activeElement)).toBe(true);
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
  click("Cancel");
  expect(handle.current?.hasLocalWork()).toBe(false);
  expect(document.activeElement).toBe(button("Create Grant"));
});

it("confirms only the original POST without restoring a subsequently withdrawn Grant", async () => {
  const { handle, transport, otherClient } = await mount();
  const create = await prepareGrant();
  const request = transport.request.getMockImplementation()!;
  transport.request.mockImplementationOnce(async (...args) => {
    await request(...args);
    throw new RequestFailure("response_lost", 0, true);
  });
  fireEvent.click(create);
  await screen.findByText("Creation is unconfirmed");
  const posts = () => transport.request.mock.calls.filter(([method]) => method === "POST");
  const created = (await otherClient.list()).items.find((item) => item.data.valid_until === null)!;
  await otherClient.withdraw(created);
  click("Refresh Grants");
  await screen.findByText(/Current Grants loaded/);
  expect(handle.current?.hasLocalWork()).toBe(true);
  expect(posts()).toHaveLength(1);
  click("Confirm original creation");
  await screen.findByText("Original creation confirmed.");
  expect(posts()).toHaveLength(2);
  expect(posts()[0]).toEqual(posts()[1]);
  expect(handle.current?.hasLocalWork()).toBe(false);
  expect((await otherClient.list()).items).toHaveLength(1);
  expect(screen.getAllByRole("article")).toHaveLength(1);
});

it("requires a new read after a concurrent replacement or an uncertain withdrawal", async () => {
  const { transport, otherClient } = await mount();
  const original = (await otherClient.list()).items[0]!;
  click("View / edit");
  await screen.findByText("Replace Grant");
  const fresh = await otherClient.replace(original, { ...original.data, remote_user: "new-user" });
  click("Review Grant");
  expect(screen.getByText(/Replacing this Grant/).textContent).toMatch(/KRL.*RevokedKeys.*direct.*Gateway/);
  click("Replace Grant");
  await screen.findByText(/Refresh Grants and review/);
  expect(button("Withdraw").hasAttribute("disabled")).toBe(true);
  click("Refresh Grants");
  await screen.findByText("new-user");
  click("Withdraw");
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toMatch(/new-user.*under this Grant.*no.*KRL.*RevokedKeys.*direct.*Gateway/s);
  expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" }));
  const content = within(dialog).getByRole("region", { name: "Review this action" });
  expect(content.tabIndex).toBe(0);
  transport.request.mockRejectedValueOnce(new RequestFailure("response_lost", 0, true));
  click("Withdraw Grant");
  await screen.findByText(/Refresh Grants and review/);
  expect(screen.getByRole("alert").contains(document.activeElement)).toBe(true);
  expect(button("Withdraw").hasAttribute("disabled")).toBe(true);
  click("Refresh Grants");
  await screen.findByText(/Current Grants loaded/);
  const writes = transport.request.mock.calls.filter(([method]) => method !== "GET");
  expect(writes.map(([method, , options]) => [method, options?.etag])).toEqual([
    ["PUT", original.etag], ["DELETE", fresh.etag],
  ]);
});

it("rejects a changed login while reviewing a withdrawal", async () => {
  const { transport } = await mount();
  click("Withdraw");
  await screen.findByRole("dialog");
  transport.sessionGeneration = 2;
  click("Withdraw Grant");
  await screen.findByText(/This session ended/);
  expect(screen.queryByRole("article")).toBeNull();
  expect(transport.request.mock.calls.every(([method]) => method === "GET")).toBe(true);
});

it.each(["session", "team"])("fences a late save after a %s change", async (change) => {
  const { transport, switchTeam, handle, onBusy } = await mount();
  const create = await prepareGrant();
  const request = transport.request.getMockImplementation()!;
  let finish!: () => void;
  transport.request.mockImplementationOnce((...args) => new Promise<ApiResponse>((resolve) => {
    finish = () => resolve(request(...args));
  }));
  fireEvent.click(create);
  expect(onBusy).toHaveBeenLastCalledWith(true);
  if (change === "team") switchTeam();
  else transport.sessionGeneration = 2;
  await act(async () => finish());
  await screen.findByText(change === "team" ? "No Host Grants" : /This session ended/);
  expect(screen.queryByText("Grant saved.")).toBeNull();
  expect(screen.queryByRole("article")).toBeNull();
  expect(handle.current?.hasLocalWork()).toBe(false);
  expect(onBusy).toHaveBeenLastCalledWith(false);
});

it("discards a pending confirmation before dispatch to a replacement session", async () => {
  const { transport } = await mount();
  const create = await prepareGrant();
  transport.request.mockRejectedValueOnce(new RequestFailure("response_lost", 0, true));
  fireEvent.click(create);
  await screen.findByText("Creation is unconfirmed");
  transport.sessionGeneration = 2;
  click("Confirm original creation");
  await screen.findByText(/This session ended/);
  expect(screen.queryByText("Creation is unconfirmed")).toBeNull();
  expect(transport.request.mock.calls.filter(([method]) => method === "POST")).toHaveLength(1);
});
