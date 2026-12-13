// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccessRequestPanel } from "~/components/console/access-requests-panel";
import { createDemoWorkspace } from "~/lib/dev-demo";
import { AccessRequestApi } from "~/lib/protocol/access-requests";
import { GrantApi } from "~/lib/protocol/grants";
import { operationId, RequestFailure, TeamApi, type ApiResponse } from "~/lib/protocol/team";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const poll = () => act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
const review = () => screen.queryByRole("heading", { name: "Review request" });

async function setup(approvals = true) {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  const { api } = createDemoWorkspace();
  const transport = { ...api.transport, request: vi.fn(api.transport.request) };
  const teamApi = new TeamApi(transport);
  const account = (await teamApi.profile()).id;
  const [first, second] = (await teamApi.organizations()).items;
  const handle = { current: null as { hasPending(): boolean } | null };
  const onBusy = vi.fn();
  const panel = (organization: string) => (
    <AccessRequestPanel
      teamApi={teamApi}
      account={account}
      organization={organization}
      disabled={false}
      handle={handle}
      onBusy={onBusy}
    />
  );
  const view = render(panel(first!.id));
  await screen.findByText("pgreader");
  await waitFor(() => expect(button("Review request").hasAttribute("disabled")).toBe(false));
  if (approvals) {
    const inbox = screen.getByRole("radio", { name: "Approvals" });
    fireEvent.click(inbox);
    await screen.findByText("ops");
    await waitFor(() => expect(document.activeElement).toBe(inbox));
  }
  click("Review request");
  await screen.findByRole("heading", { name: "Review request" });
  await waitFor(() => expect(document.activeElement).toBe(review()));
  return {
    transport, handle, onBusy,
    posts: () => transport.request.mock.calls.filter(([method]) => method === "POST"),
    switchTeam: () => view.rerender(panel(second!.id)),
    otherClient: new AccessRequestApi(api.transport, first!.id, account),
    grants: new GrantApi(api.transport, first!.id),
  };
}

it("keeps an unchanged review and keyboard focus across refreshes, including an empty inbox", async () => {
  const { transport, grants } = await setup();
  button("Approve").focus();
  const before = transport.request.mock.calls.length;
  await poll();
  expect(transport.request.mock.calls).toHaveLength(before + 1);
  expect(document.activeElement).toBe(button("Approve"));
  click("Approve");
  await screen.findByText("No requests awaiting your approval");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByText("Request action confirmed.")));
  const grant = (await grants.list()).items.at(-1)!;
  expect(Date.parse(grant.data.valid_until!) - Date.parse(grant.data.valid_from)).toBe(1_800_000);
  const after = transport.request.mock.calls.length;
  await poll();
  expect(transport.request.mock.calls).toHaveLength(after + 1);
});

it("closes a review when the request leaves the authorized inbox", async () => {
  const { otherClient, posts, grants } = await setup();
  const pending = (await otherClient.list("approvals")).items[0]!;
  await otherClient.decide(pending, "deny", operationId());
  await poll();
  expect(review()).toBeNull();
  expect(screen.getByText(/request changed or left this view/)).toBeTruthy();
  expect(posts()).toHaveLength(0);
  expect((await grants.list()).items).toHaveLength(1);
});

it("disables a request at its deadline without issuing a decision", async () => {
  const { posts } = await setup();
  vi.setSystemTime(Date.now() + 86_400_000);
  await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
  expect(screen.getByText("Deadline passed")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Deny" })).toBeNull();
  expect(posts()).toHaveLength(0);
});

it("does not replace a confirmed cancellation with an older background response", async () => {
  const { transport } = await setup(false);
  const request = transport.request.getMockImplementation()!;
  let release!: () => void;
  transport.request.mockImplementationOnce((...args) => {
    const stale = request(...args);
    return new Promise<ApiResponse>((resolve) => { release = () => resolve(stale); });
  });
  await poll();
  click("Cancel request");
  await screen.findByText(/Cancelled/);
  await act(async () => release());
  expect(screen.getByText(/Cancelled/)).toBeTruthy();
  expect(screen.queryByText(/Pending/)).toBeNull();
});

it("requires explicit review after a version conflict even when automatic refresh succeeds", async () => {
  const { transport, posts } = await setup();
  transport.request.mockRejectedValueOnce(new RequestFailure("organization.precondition_failed", 412));
  click("Deny");
  await screen.findByRole("alert");
  await poll();
  expect(screen.getByText(/Refresh and review the current request/)).toBeTruthy();
  expect(review()).toBeNull();
  expect(posts()).toHaveLength(1);
});

it("confirms an uncertain approval with its original key, body and ETag without restoring access", async () => {
  const { transport, handle, posts, grants } = await setup();
  const request = transport.request.getMockImplementation()!;
  transport.request.mockImplementationOnce(async (...args) => {
    await request(...args);
    throw new RequestFailure("response_lost", 0, true);
  });
  click("Approve");
  await screen.findByText("Confirm original action");
  expect(handle.current?.hasPending()).toBe(true);
  const granted = (await grants.list()).items.at(-1)!;
  await grants.withdraw(granted);
  await poll();
  expect(posts()).toHaveLength(1);
  click("Confirm original action");
  await screen.findByText(/Original action confirmed/);
  expect(handle.current?.hasPending()).toBe(false);
  expect(posts()).toHaveLength(2);
  expect(posts()[0]).toEqual(posts()[1]);
  await expect(grants.get(granted.id)).rejects.toMatchObject({ status: 404 });
  expect((await grants.list()).items).toHaveLength(1);
});

it.each(["team", "session"])("fences a delayed decision on %s change", async (change) => {
  const { transport, switchTeam, handle, onBusy } = await setup();
  const request = transport.request.getMockImplementation()!;
  let finish!: () => void;
  transport.request.mockImplementationOnce((...args) => new Promise<ApiResponse>((resolve) => {
    finish = () => resolve(request(...args));
  }));
  click("Deny");
  expect(onBusy).toHaveBeenLastCalledWith(true);
  if (change === "team") switchTeam();
  else transport.sessionGeneration = 2;
  await act(async () => finish());
  await screen.findByText(change === "team" ? /No requests awaiting/ : /This session ended/);
  expect(screen.queryByText("Request action confirmed.")).toBeNull();
  expect(screen.queryByRole("article")).toBeNull();
  expect(handle.current?.hasPending()).toBe(false);
  expect(onBusy).toHaveBeenLastCalledWith(false);
});
