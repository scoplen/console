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
import { AppearanceProvider } from "~/lib/theme";

afterEach(cleanup);

const attempt = "019a0000-0000-7000-8000-000000000001";
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));

async function setup() {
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
      hosting_origin: "https://hosting.example.test",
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
          session={{ busy: false, expired: false, blocked: false, message: "" }}
          onLock={lock}
          onSignOut={vi.fn()}
        />
      </LocaleProvider>
    </AppearanceProvider>,
  );
  const selector = await screen.findByRole("combobox");
  fireEvent.change(selector, { target: { value: organization } });
  await act(async () => { click("Review binding"); });
  expect(button("Approve binding")).toBeTruthy();
  return { request, path, reply, lock, view };
}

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
  const { request, reply, lock, view } = await setup();
  let finish!: (reply: ApiResponse) => void;
  request.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  click("Approve binding");
  expect(button("Sign out").matches(":disabled")).toBe(true);
  click("Lock");
  expect(lock).toHaveBeenCalledOnce();
  view.unmount();
  await act(async () => { finish(reply("approved")); });
  expect(screen.queryByText("Binding approved in Scoplen")).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});
