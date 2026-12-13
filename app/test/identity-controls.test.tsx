// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthConnectionPanel } from "~/components/console/auth-connection-panel";
import { IssuerDraftPanel } from "~/components/console/issuer-draft-panel";
import { MemberLinkPanel } from "~/components/console/member-link-panel";
import {
  RequestFailure,
  TeamApi,
  type AccountTransport,
  type ApiResponse,
} from "~/lib/protocol/team";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const id = (n: number) => `019a0000-0000-7000-8000-00000000000${n}`;
const [account, organization, membership, link, connection, device, attempt] = [
  1, 2, 3, 4, 5, 6, 7,
].map(id);
const now = new Date().toISOString();
const target = {
  issuer: "https://issuer.example/t/",
  client_id: "appExample",
  space_id: "spc_Example",
};
const context = { organization_id: organization, membership_id: membership };
const version = (id: string) => ({ id, etag: `"${id}"` });
const member = { ...context, ...version(link), created_at: now };
const draft = {
  ...version(id(8)),
  created_at: now,
  updated_at: now,
  data: { organization_id: organization, issuer: target.issuer },
};
const result = (value: unknown, etag: string | null = null) => ({
  value,
  etag,
});

function fixture() {
  const request = vi.fn<AccountTransport["request"]>();
  const transport = { origin: "https://console.example", request, sessionGeneration: 1 };
  const api = new TeamApi(transport);
  api.accountId = account;
  const handle = { current: null as { hasLocalWork(): boolean } | null };
  const props = { api, organization, disabled: false, handle, onBusy: vi.fn() };
  return { props, request, transport };
}

const linked = {
  ...context,
  link: member,
  connection: { ...version(connection), ...target },
};
const checkLink = () => fireEvent.click(screen.getByText("Check current link"));
const verified = /Device sign-in verified until/;

async function pendingSignIn() {
  const { props, request, transport } = fixture();
  const proof = {
    ...context,
    id: attempt,
    device_id: device,
    link_id: link,
    connection_revision: connection,
    expires_at: new Date(Date.now() + 120_000).toISOString(),
  };
  request
    .mockResolvedValueOnce(result(linked))
    .mockResolvedValueOnce(
      result({
        ...context,
        items: [{ id: device, display_name: "Test laptop", enrolled_at: now }],
        next_cursor: null,
      }),
    )
    .mockResolvedValueOnce(
      result({
        ...proof,
        status: "pending",
        authorization_url: target.issuer + "authorize",
      }),
    );
  render(
    <MemberLinkPanel
      {...props}
      membership={membership}
      username="member"
      teamName="Engineering"
    />,
  );
  checkLink();
  fireEvent.click(await screen.findByText("Show enrolled devices"));
  fireEvent.keyDown(
    await screen.findByRole("button", { name: /Enrolled device/ }),
    { key: "ArrowDown" },
  );
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Enter" });
  fireEvent.click(screen.getByText("Start device sign-in"));
  const navigation = await screen.findByRole("link", {
    name: "Open provider sign-in",
  });
  return { props, request, navigation, proof, transport };
}

async function verifiedSignIn() {
  const { props, request, proof, transport } = await pendingSignIn();
  const expires = new Date(Date.now() + 60_000).toISOString();
  request.mockResolvedValueOnce(result({
    ...proof, status: "verified", proof_expires_at: expires,
  }));
  fireEvent.click(screen.getByText("Check sign-in result"));
  await screen.findByText(verified);
  return { props, request, expires, transport };
}

it("only the linked member can choose a device and leave a pending sign-in", async () => {
  const { props, request, navigation } = await pendingSignIn();
  request.mockResolvedValueOnce(result(undefined));
  expect(navigation.getAttribute("rel")).toBe("noopener noreferrer");
  expect(navigation.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(props.handle.current?.hasLocalWork()).toBe(true);
  expect(
    screen
      .getByRole("button", { name: "Unlink identity" })
      .hasAttribute("disabled"),
  ).toBe(true);
  fireEvent.click(screen.getByText("Abandon sign-in"));
  await screen.findByText("Device sign-in abandoned.");
  expect(screen.queryByRole("link")).toBeNull();
  expect(props.handle.current?.hasLocalWork()).toBe(false);
});

it("shows the pending Device and deadline and releases an expired attempt on return", async () => {
  vi.useFakeTimers({ toFake: ["Date", "performance"] });
  const { proof, request, props } = await pendingSignIn();
  expect(screen.getByText(device)).toBeTruthy();
  expect(screen.getByText(/Complete sign-in by/).querySelector("time")?.dateTime)
    .toBe(proof.expires_at);
  vi.setSystemTime(Date.parse(proof.expires_at));
  fireEvent(document, new Event("visibilitychange"));
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.queryByText("Check sign-in result")).toBeNull();
  expect(screen.getByText(/The device sign-in request expired/)).toBeTruthy();
  expect(props.handle.current?.hasLocalWork()).toBe(false);
  expect(screen.getByText("Check current link").matches(":disabled")).toBe(false);
  vi.setSystemTime(Date.parse(proof.expires_at) - 30_000);
  fireEvent.click(screen.getByText("Unlink identity"));
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.queryByText("Check sign-in result")).toBeNull();
  expect(request).toHaveBeenCalledTimes(3);
});

it.each(["focus", "pageshow"])("rechecks proof expiry on %s without making a request", async (event) => {
  vi.useFakeTimers({ toFake: ["Date", "performance"] });
  const { expires, request } = await verifiedSignIn();
  vi.setSystemTime(Date.parse(expires));
  fireEvent(window, new Event(event));
  expect(screen.queryByText(verified)).toBeNull();
  expect(screen.getByText(/Device sign-in expired/)).toBeTruthy();
  vi.setSystemTime(Date.parse(expires) - 1_000);
  fireEvent.click(screen.getByText("Unlink identity"));
  expect(screen.queryByText(verified)).toBeNull();
  expect(request).toHaveBeenCalledTimes(4);
});

it("cannot restore a late status after the pending window expired", async () => {
  vi.useFakeTimers({ toFake: ["Date", "performance"] });
  const { proof, request } = await pendingSignIn();
  const deferred = Promise.withResolvers<ApiResponse>();
  request.mockReturnValueOnce(deferred.promise);
  fireEvent.click(screen.getByText("Check sign-in result"));
  vi.setSystemTime(Date.parse(proof.expires_at));
  fireEvent(window, new Event("focus"));
  vi.setSystemTime(Date.parse(proof.expires_at) - 1_000);
  await act(async () => deferred.resolve(result({
    ...proof, status: "verified",
    proof_expires_at: new Date(Date.now() + 60_000).toISOString(),
  })));
  expect(screen.queryByText(verified)).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText(/The device sign-in request expired/)).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(4);
});

it("keeps an uncertain abandonment visible after expiry without another delete", async () => {
  vi.useFakeTimers({ toFake: ["Date", "performance"] });
  const { proof, request } = await pendingSignIn();
  request.mockRejectedValueOnce(new RequestFailure("response_lost", 0, true));
  fireEvent.click(screen.getByText("Abandon sign-in"));
  await screen.findByRole("alert");
  vi.setSystemTime(Date.parse(proof.expires_at));
  fireEvent(window, new Event("focus"));
  expect(screen.getByText(/The device sign-in request expired/)).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("outcome is unconfirmed");
  expect(request.mock.calls.map(([method]) => method)).toEqual(["GET", "GET", "POST", "DELETE"]);
});

it("hides a verified result during recheck and restores only its original expiry", async () => {
  const { request, expires } = await verifiedSignIn();
  const deferred = Promise.withResolvers<ApiResponse>();
  request.mockReturnValueOnce(deferred.promise);
  checkLink();
  expect(screen.queryByText(verified)).toBeNull();
  expect(screen.queryByText("Start device sign-in")).toBeNull();
  await act(async () => deferred.resolve(result(structuredClone(linked))));
  const proof = await screen.findByText(verified);
  expect(proof.querySelector("time")?.dateTime).toBe(expires);
  expect(screen.getByText(device)).toBeTruthy();
  expect(request.mock.calls.slice(4)).toEqual([
    ["GET", `/api/v1/orgs/${organization}/auth-link`],
  ]);
});

it.each([
  ["new link", { ...linked, link: { ...member, ...version(id(9)) } }],
  ["link timestamp", { ...linked, link: { ...member, created_at: "2025-03-01T00:00:00Z" } }],
  ["new revision", { ...linked, connection: { ...linked.connection, ...version(id(9)) } }],
  ["issuer", { ...linked, connection: { ...linked.connection, issuer: "https://two.example/" } }],
  ["client", { ...linked, connection: { ...linked.connection, client_id: "appTwo" } }],
  ["Space", { ...linked, connection: { ...linked.connection, space_id: "spc_Two" } }],
] as const)("clears the previous Device result on a change to %s", async (_, changed) => {
  const { request } = await verifiedSignIn();
  request.mockResolvedValueOnce(result(changed));
  checkLink();
  await screen.findByText("Show enrolled devices");
  expect(screen.queryByText(verified)).toBeNull();
});

it.each(["transport", "bad etag", "other membership", "unlinked", "suspended"])(
  "a %s read cannot resurrect a Device result on a later identical read",
  async (change) => {
    const { request } = await verifiedSignIn();
    if (change === "transport") request.mockRejectedValueOnce(new RequestFailure("response_lost"));
    if (change === "bad etag") request.mockResolvedValueOnce(result({ ...linked, link: { ...member, etag: '"bad"' } }));
    if (change === "other membership") request.mockResolvedValueOnce(result({ ...linked, membership_id: id(9) }));
    if (change === "unlinked") request.mockResolvedValueOnce(result({ ...linked, link: null }));
    if (change === "suspended") request.mockResolvedValueOnce(result({ ...linked, connection: null }));
    checkLink();
    if (change === "unlinked") await screen.findByText("Start identity verification");
    else if (change === "suspended") await screen.findByText("This team has no active identity provider.");
    else await screen.findByRole("alert");
    expect(screen.queryByText(verified)).toBeNull();
    request.mockResolvedValueOnce(result(linked));
    checkLink();
    await screen.findByText("Show enrolled devices");
    expect(screen.queryByText(verified)).toBeNull();
    expect(request).toHaveBeenCalledTimes(6);
  },
);

it.each(["account", "origin", "generation", "expiry", "clock rollback"])(
  "a recheck that crosses a change in %s cannot restore success",
  async (change) => {
    vi.useFakeTimers({ toFake: ["Date", "performance"] });
    const { request, props, transport, expires } = await verifiedSignIn();
    const deferred = Promise.withResolvers<ApiResponse>();
    request.mockReturnValueOnce(deferred.promise);
    checkLink();
    if (change === "account") props.api.accountId = id(9);
    if (change === "origin") transport.origin = "https://other.example";
    if (change === "generation") transport.sessionGeneration++;
    if (change === "expiry") vi.setSystemTime(Date.parse(expires));
    if (change === "clock rollback") {
      vi.advanceTimersByTime(61_000);
      vi.setSystemTime(Date.parse(expires) - 5_000);
    }
    await act(async () => deferred.resolve(result(linked)));
    expect(screen.queryByText(verified)).toBeNull();
    expect(request).toHaveBeenCalledTimes(5);
  },
);

it("clears the previous result when the enrolled devices are refreshed", async () => {
  const { request } = await verifiedSignIn();
  request.mockResolvedValueOnce(result({
    ...context,
    items: [{ id: device, display_name: "Test laptop", enrolled_at: now }],
    next_cursor: null,
  }));
  fireEvent.click(screen.getByText("Refresh devices"));
  fireEvent.keyDown(
    await screen.findByRole("button", { name: /Enrolled device/ }),
    { key: "ArrowDown" },
  );
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Enter" });
  expect(screen.queryByText(verified)).toBeNull();
});

it("a named member review offers no device proof actions", async () => {
  const { props, request } = fixture();
  request.mockResolvedValueOnce(result({ ...context, link: member }));
  render(
    <MemberLinkPanel
      {...props}
      membership={membership}
      username="other"
      teamName="Engineering"
      named
    />,
  );
  fireEvent.click(screen.getByText("Check current link"));
  fireEvent.click(await screen.findByText("Withdraw member link"));
  expect(screen.getByText(/Remove the reviewed identity link/).textContent)
    .toMatch(/membership remain active.*receipt recovery.*does not revoke issued certificates/);
  expect(screen.queryByText("Device sign-in")).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it("tests sign-in in the original team without activating a connection", async () => {
  const { props, request } = fixture();
  const login = {
    id: attempt,
    organization_id: organization,
    draft_generation: draft.id,
    status: "pending",
    expires_at: new Date(Date.now() + 120_000).toISOString(),
  };
  request
    .mockResolvedValueOnce(result(draft, draft.etag))
    .mockResolvedValueOnce(result({ ...login, authorization_url: target.issuer + "authorize" }))
    .mockResolvedValueOnce(result({ ...login, status: "verified" }));
  render(<IssuerDraftPanel {...props} teamName="Engineering" />);
  const field = await screen.findByLabelText("Client secret") as HTMLInputElement;
  expect(field.type).toBe("password");
  fireEvent.change(field, { target: { value: "test-only" } });
  fireEvent.change(screen.getByLabelText("Client ID"), { target: { value: target.client_id } });
  fireEvent.click(screen.getByText("Start sign-in test"));
  const link = await screen.findByRole("link", { name: "Open Auth sign-in in a new tab" });
  expect(field.value).toBe("");
  expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  expect(link.getAttribute("referrerpolicy")).toBe("no-referrer");
  fireEvent.click(screen.getByText("Check test result"));
  await screen.findByText(/Sign-in verified. This test leaves team access/);
  expect(screen.queryByRole("link")).toBeNull();
  const path = `/api/v1/orgs/${organization}/auth-connection-draft`;
  expect(request.mock.calls.map(([method, path]) => [method, path])).toEqual([
    ["GET", path],
    ["POST", path + "/test-login"],
    ["GET", path + "/test-login/" + attempt],
  ]);
  expect(request.mock.calls[1]![2]?.etag).toBe(draft.etag);
});

it("validates the case-sensitive Space ID and waits for explicit Owner activation", async () => {
  const { props, request } = fixture();
  const settings = { ...target, space_id: "spc_Space-1" };
  const candidate = {
    ...settings,
    id: attempt,
    organization_id: organization,
    draft_generation: draft.id,
    expected_revision: null,
    status: "pending",
    expires_at: new Date(Date.now() + 120_000).toISOString(),
  };
  const installed = {
    ...version(connection),
    created_at: now,
    updated_at: now,
    data: { ...settings, organization_id: organization, status: "active" },
  };
  request
    .mockRejectedValueOnce(new RequestFailure("organization.not_found", 404))
    .mockResolvedValueOnce(result({ ...candidate, authorization_url: target.issuer + "authorize" }))
    .mockResolvedValueOnce(result({ ...candidate, status: "verified" }))
    .mockResolvedValueOnce(result(installed, installed.etag));
  render(<AuthConnectionPanel {...props} draft={draft} />);
  fireEvent.click(screen.getByText("Read connection status"));
  const field = await screen.findByLabelText("Auth Space ID") as HTMLInputElement;
  const pattern = new RegExp(`^(?:${field.pattern})$`, "v");
  for (const value of ["spc_", "SPC_abc", "spc_x/", "spc_有", "spc_" + "z".repeat(93)])
    expect(pattern.test(value)).toBe(false);
  for (const value of [settings.space_id, "spc_" + "A".repeat(92)])
    expect(pattern.test(value)).toBe(true);
  const secret = screen.getByLabelText("Client secret") as HTMLInputElement;
  fireEvent.change(secret, { target: { value: "test-only" } });
  fireEvent.change(screen.getByLabelText("Client ID"), { target: { value: target.client_id } });
  fireEvent.change(field, { target: { value: settings.space_id } });
  fireEvent.click(screen.getByText("Start candidate verification"));
  const link = await screen.findByRole("link", { name: "Open Auth sign-in in a new tab" });
  expect(secret.value).toBe("");
  expect(link.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(screen.queryByText("Activate connection")).toBeNull();
  fireEvent.click(screen.getByText("Check verification"));
  const activate = await screen.findByText("Activate connection");
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[1]![2]?.body).toMatchObject({ space_id: settings.space_id });
  fireEvent.click(activate);
  await screen.findByText("The original activation is confirmed.");
  expect(request.mock.calls[3]![1]).toContain(`/activations/${attempt}/confirm`);
});

it("clears candidate credentials when a new draft replaces the reviewed issuer", async () => {
  const { props, request } = fixture();
  request.mockRejectedValueOnce(new RequestFailure("organization.not_found", 404));
  const view = render(<AuthConnectionPanel {...props} draft={draft} />);
  fireEvent.click(screen.getByText("Read connection status"));
  fireEvent.change(await screen.findByLabelText("Client secret"), { target: { value: "test-only" } });
  const replacement = { ...draft, ...version(id(9)), data: { ...draft.data, issuer: "https://new.example/" } };
  view.rerender(<AuthConnectionPanel {...props} draft={replacement} />);
  expect((screen.getByLabelText("Client secret") as HTMLInputElement).value).toBe("");
  expect(request).toHaveBeenCalledOnce();
});

it("clears a submitted key and requires another review after an uncertain change", async () => {
  const { props, request } = fixture();
  const resource = {
    ...version(connection),
    created_at: now,
    updated_at: now,
    data: { ...target, organization_id: organization, status: "active" },
  };
  request
    .mockResolvedValueOnce(result(resource, resource.etag))
    .mockRejectedValueOnce(new RequestFailure("organization.not_found", 404))
    .mockRejectedValueOnce(new RequestFailure("response_lost", 0, true));
  render(<AuthConnectionPanel {...props} />);
  fireEvent.click(screen.getByText("Read governance status"));
  fireEvent.click(await screen.findByText("Review requirement"));
  expect(screen.getByText(/When EvenRel is required/).textContent)
    .toMatch(/denial blocks.*receipt recovery.*membership active.*no certificates.*KRL.*RevokedKeys.*direct.*Gateway/);
  const field = screen.getByLabelText(
    "Dedicated EvenRel API key",
  ) as HTMLInputElement;
  expect(field.type).toBe("password");
  fireEvent.change(field, { target: { value: "ply_sk_fixture.disposable" } });
  fireEvent.click(screen.getByText("Require EvenRel"));
  await screen.findByText(/Read governance status again/);
  expect(field.value).toBe("");
  expect(screen.queryByText("Review requirement")).toBeNull();
  expect(document.querySelector('input[name="api_key"]')).toBeNull();
  expect(request).toHaveBeenCalledTimes(3);
});
