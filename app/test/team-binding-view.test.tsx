// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TeamBindingView } from "~/components/console/team-binding-view";
import { createDemoWorkspace } from "~/lib/dev-demo";
import { LocaleProvider } from "~/lib/locale";
import {
  RequestFailure,
  TeamApi,
  type AccountTransport,
  type ApiResponse,
} from "~/lib/protocol/team";
import type { BindingHost } from "~/lib/team-frame";
import { AppearanceProvider } from "~/lib/theme";

afterEach(cleanup);

const attempt = "019a0000-0000-7000-8000-000000000001";
const hostingOrigin = "https://hosting.example.test";
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));

async function setup(bindingHost?: BindingHost) {
  const { api } = createDemoWorkspace();
  await api.profile();
  const organization = (await api.organizations()).items[0]!.id;
  const path = `/api/v1/orgs/${organization}/hosting/team-bindings/${attempt}`;
  const request = vi.fn<AccountTransport["request"]>();
  const transport: AccountTransport = {
    ...api.transport,
    request: (method, url, options) => url.startsWith(path)
      ? request(method, url, options)
      : api.transport.request(method, url, options),
  };
  const reply = (status: "pending" | "approved" | "redeemed") => ({
    etag: null,
    value: {
      id: attempt,
      hosting_origin: hostingOrigin,
      deployment_origin: api.transport.origin,
      allocation_id: "team-a",
      hosting_tenant_id: "tenant-a",
      status,
      expires_at: "2025-10-20T05:08:11.36Z",
    },
  });
  request.mockResolvedValueOnce(reply("pending"));
  const lock = vi.fn();
  const view = render(
    <AppearanceProvider>
      <LocaleProvider initial="en">
        <TeamBindingView
          api={new TeamApi(transport)}
          attempt={attempt}
          bindingHost={bindingHost}
          session={{ busy: false, expired: false, blocked: false, message: "" }}
          onLock={lock}
          onSignOut={vi.fn()}
        />
      </LocaleProvider>
    </AppearanceProvider>,
  );
  const selector = await screen.findByRole("button", { name: /Select an organization/ });
  fireEvent.keyDown(selector, { key: "ArrowDown" });
  expect(screen.getAllByRole("option")).toHaveLength(1);
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Enter" });
  await act(async () => { click("Review binding"); });
  if (!bindingHost || bindingHost.origin === hostingOrigin) expect(button("Approve binding")).toBeTruthy();
  return { request, path, reply, lock, view };
}

it("rejects an embedded review for a different hosting origin before approval", async () => {
  const notify = vi.fn();
  const { request } = await setup({ kind: "binding", origin: "https://other.example.test", notify });
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.queryByText("Approve binding")).toBeNull();
  expect(screen.queryByText("tenant-a")).toBeNull();
  expect(request.mock.calls.map(([method]) => method)).toEqual(["GET"]);
  expect(notify).not.toHaveBeenCalled();
});

it("keeps a non-owner in the hosted panel without a standalone Console link", async () => {
  const { api } = createDemoWorkspace();
  vi.spyOn(api, "organizations").mockResolvedValue({ items: [], next_cursor: null });
  render(
    <AppearanceProvider>
      <LocaleProvider initial="en">
        <TeamBindingView
          api={api}
          attempt={attempt}
          bindingHost={{ kind: "binding", origin: hostingOrigin, notify: vi.fn() }}
          session={{ busy: false, expired: false, blocked: false, message: "" }}
          onLock={vi.fn()}
          onSignOut={vi.fn()}
        />
      </LocaleProvider>
    </AppearanceProvider>,
  );
  expect(await screen.findByText("Owner access is required")).toBeTruthy();
  expect(button("Sign out")).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.queryByText("Approve binding")).toBeNull();
});

it("notifies a verified host only after a confirmed response, including recovery", async () => {
  const notify = vi.fn();
  const { request, reply } = await setup({ kind: "binding", origin: hostingOrigin, notify });
  expect(notify).not.toHaveBeenCalled();
  request.mockRejectedValueOnce(new RequestFailure("response_lost", 0, true))
    .mockResolvedValueOnce(reply("approved"))
    .mockResolvedValueOnce(reply("redeemed"));
  await act(async () => { click("Approve binding"); });
  expect(notify).not.toHaveBeenCalled();
  await act(async () => { click("Check confirmation"); });
  await act(async () => { click("Check confirmation"); });
  expect(notify.mock.calls).toEqual([[reply("approved").value], [reply("redeemed").value]]);
  expect(request.mock.calls.map(([method]) => method)).toEqual(["GET", "POST", "GET", "GET"]);
});

it("checks hosting receipt with a single explicit read and never repeats the approval", async () => {
  const { request, path, reply } = await setup();
  request.mockResolvedValueOnce(reply("approved")).mockResolvedValueOnce(reply("redeemed"));
  await act(async () => { click("Approve binding"); });
  expect(screen.getByText("Binding approved in Scoplen")).toBeTruthy();
  expect(document.activeElement?.textContent).toContain("Binding approved in Scoplen");
  expect(request).toHaveBeenCalledTimes(2);
  await act(async () => { click("Check confirmation"); });
  expect(screen.getByText("Hosting service received the confirmation")).toBeTruthy();
  expect(document.activeElement?.textContent).toContain("Hosting service received the confirmation");
  expect(screen.queryByRole("button", { name: "Check confirmation" })).toBeNull();
  expect(request.mock.calls.map(([method, url]) => [method, url])).toEqual([
    ["GET", path], ["POST", path + "/approve"], ["GET", path],
  ]);
});

it("requires a read after uncertain approval and hides prior details when authority is lost", async () => {
  const { request, reply } = await setup();
  request.mockRejectedValueOnce(new RequestFailure("organization.commit_outcome_unknown", 503, true))
    .mockResolvedValueOnce(reply("approved"))
    .mockRejectedValueOnce(new RequestFailure("organization.not_found", 404));
  await act(async () => { click("Approve binding"); });
  expect(screen.queryByRole("button", { name: "Approve binding" })).toBeNull();
  await act(async () => { click("Check confirmation"); });
  expect(screen.getByText("Binding approved in Scoplen")).toBeTruthy();
  await act(async () => { click("Check confirmation"); });
  expect(screen.getByRole("alert").textContent).toContain("unavailable");
  expect(document.activeElement?.textContent).toContain("unavailable");
  expect(screen.queryByText("Binding approved in Scoplen")).toBeNull();
  expect(screen.queryByText("tenant-a")).toBeNull();
  expect(screen.queryByRole("button", { name: "Approve binding" })).toBeNull();
  expect(request.mock.calls.map(([method]) => method)).toEqual(["GET", "POST", "GET", "GET"]);
});

it("retries a failed receipt check without reopening approval or changing the target", async () => {
  const { request, reply } = await setup();
  request.mockResolvedValueOnce(reply("approved"))
    .mockRejectedValueOnce(new RequestFailure("response_lost"))
    .mockResolvedValueOnce(reply("redeemed"));
  await act(async () => { click("Approve binding"); });
  await act(async () => { click("Check confirmation"); });
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.getByText("tenant-a")).toBeTruthy();
  expect(screen.queryByText("Approve binding")).toBeNull();
  expect(screen.queryByText("Change organization")).toBeNull();
  await act(async () => { click("Check confirmation"); });
  expect(screen.getByText("Hosting service received the confirmation")).toBeTruthy();
  expect(request.mock.calls.map(([method]) => method)).toEqual(["GET", "POST", "GET", "GET"]);
});

it("allows local locking while approval is pending without replaying a late result", async () => {
  const notify = vi.fn();
  const { request, reply, lock, view } = await setup({ kind: "binding", origin: hostingOrigin, notify });
  let finish!: (reply: ApiResponse) => void;
  request.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  click("Approve binding");
  expect(button("Sign out").matches(":disabled")).toBe(true);
  click("Lock");
  expect(lock).toHaveBeenCalledOnce();
  view.unmount();
  await act(async () => { finish(reply("approved")); });
  expect(screen.queryByText("Binding approved in Scoplen")).toBeNull();
  expect(notify).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledTimes(2);
});
