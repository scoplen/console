// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuditPanel } from "~/components/console/audit-panel";
import { createDemoWorkspace } from "~/lib/dev-demo";
import { RequestFailure, type ApiResponse } from "~/lib/protocol/team";

afterEach(cleanup);

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

async function setup() {
  const { api } = createDemoWorkspace();
  await api.profile();
  const [first, second] = (await api.organizations()).items;
  const transport = {
    ...api.transport,
    request: vi.fn(api.transport.request),
  };
  const panel = (organization: string) => (
    <AuditPanel organization={organization} transport={transport} disabled={false} />
  );
  const view = render(panel(first!.id));
  await screen.findByText("#2");
  await waitFor(() => expect(screen.getByRole("button", { name: "Search audit" }).hasAttribute("disabled")).toBe(false));
  return {
    transport,
    switchTeam: () => view.rerender(panel(second!.id)),
  };
}

it("focuses filtered results and verifies the requested interval independently", async () => {
  await setup();
  fill("Exact event class", "organization.grant_created");
  click("Search audit");
  await screen.findByText("#1");
  expect(screen.queryByText("#2")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByText("#1").closest("summary")));
  fill("From sequence", "1");
  fill("Through sequence", "2");
  click("Verify range");
  const heading = await screen.findByRole("heading", { name: "Hash chain verified" });
  await waitFor(() => expect(document.activeElement).toBe(heading));
  expect(screen.getByText(/Included signed checkpoint/)).toBeTruthy();
  fill("Through sequence", "1");
  click("Verify range");
  await screen.findByText(/No checkpoint is included/);
  expect(screen.queryByText(/Included signed checkpoint/)).toBeNull();
  fill("Through sequence", "3");
  click("Verify range");
  const alert = await screen.findByRole("alert");
  await waitFor(() => expect(alert.contains(document.activeElement)).toBe(true));
  expect(screen.queryByText("Hash chain verified")).toBeNull();
});

it("focuses the first newly loaded event and retains the applied filter for paging", async () => {
  const { transport } = await setup();
  const read = transport.request.getMockImplementation()!;
  transport.request.mockImplementationOnce((method, path, options) =>
    read(method, path.replace("limit=50", "limit=1"), options),
  );
  click("Search audit");
  await screen.findByRole("button", { name: "Load earlier events" });
  fill("Exact event class", "organization.missing");
  click("Load earlier events");
  await screen.findByText("#1");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByText("#1").closest("summary")));
  expect(screen.getByText("#2")).toBeTruthy();
  click("Search audit");
  const empty = await screen.findByText("No matching events");
  await waitFor(() => expect(document.activeElement).toBe(empty));
});

it.each(["team", "session"])("discards late range data when the %s changes", async (change) => {
  const { transport, switchTeam } = await setup();
  const read = transport.request.getMockImplementation()!;
  let finish!: () => void;
  transport.request.mockImplementationOnce((...args) =>
    new Promise<ApiResponse>((resolve) => {
      finish = () => resolve(read(...args));
    }),
  );
  fill("From sequence", "1");
  fill("Through sequence", "2");
  click("Verify range");
  await screen.findByText("Reading audit…");
  if (change === "team") switchTeam();
  else transport.sessionGeneration = 2;
  await act(async () => finish());
  const failure = await screen.findByRole("alert");
  expect(failure.textContent).toMatch(change === "team" ? /permissions/ : /session has ended/);
  expect(screen.queryByText("#1")).toBeNull();
  expect(screen.queryByText("Hash chain verified")).toBeNull();
  if (change === "team") expect((screen.getByLabelText("From sequence") as HTMLInputElement).value).toBe("");
});

it.each([401, 403, 503])("does not report an integrity failure on HTTP %s", async (status) => {
  const { transport } = await setup();
  fill("From sequence", "1");
  fill("Through sequence", "2");
  transport.request.mockRejectedValueOnce(new RequestFailure("read_failed", status));
  click("Verify range");
  await screen.findByRole("alert");
  expect(screen.queryByText(/Hash chain/)).toBeNull();
  expect(Boolean(screen.queryByText("#1"))).toBe(status === 503);
});
