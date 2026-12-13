// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  InventoryImportPanel,
  type InventoryImportHandle,
} from "~/components/console/inventory-import-panel";
import { createDemoWorkspace } from "~/lib/dev-demo";
import { InventoryCsvFailure } from "~/lib/protocol/inventory-import";
import type { InventoryOpenSshCandidate } from "~/lib/protocol/inventory-openssh";
import { RequestFailure } from "~/lib/protocol/team";

afterEach(cleanup);

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const fields = { name: "Direct", address: "example.com", port: 22, username: " Ops " };
const upload = (name: string) => {
  const file = new File(["example"], "local-file-name");
  fireEvent.change(screen.getByLabelText(name, { selector: "input[type=file]" }), {
    target: { files: [file] },
  });
};

async function mount() {
  const { api } = createDemoWorkspace();
  const account = (await api.profile()).id;
  const [first, second] = (await api.organizations()).items;
  const handle = { current: null as InventoryImportHandle | null };
  const parser = { parse: vi.fn(async () => [fields]) };
  const openssh = {
    parse: vi.fn(async (): Promise<InventoryOpenSshCandidate[]> => [
      { status: "ready", candidate: 1, fields },
      { status: "blocked", diagnostic: { kind: "missing_username", candidate: 2, line: 3 } },
      { status: "ready", candidate: 3, fields: { ...fields, name: "Another" } },
    ]),
  };
  const request = vi.spyOn(api.transport, "request");
  const onImported = vi.fn(async () => { await api.list(first!.id, "hosts"); });
  const onBusy = vi.fn();
  const panel = (organization: string) => (
    <InventoryImportPanel
      teamApi={api}
      organization={organization}
      account={account}
      parser={parser}
      openssh={openssh}
      disabled={false}
      handle={handle}
      onBusy={onBusy}
      onImported={onImported}
      onClose={vi.fn()}
    />
  );
  const view = render(panel(first!.id));
  return {
    api, request, handle, parser, onImported,
    team: first!.id,
    switchTeam: () => view.rerender(panel(second!.id)),
    posts: () => request.mock.calls.filter(([method]) => method === "POST"),
  };
}

it("focuses fixed CSV diagnostics and the next preview without submitting any source data", async () => {
  const { parser, request } = await mount();
  parser.parse.mockRejectedValueOnce(new InventoryCsvFailure("invalid_cell", 1, "port"));
  upload("CSV file");
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toMatch(/Data record 1.*Port/);
  await waitFor(() => expect(document.activeElement).toBe(alert.parentElement));
  upload("CSV file");
  const heading = await screen.findByText("Review CSV rows");
  await waitFor(() => expect(document.activeElement).toBe(heading.parentElement));
  expect(screen.getByText("Ops").textContent).toBe(" Ops ");
  expect(screen.queryByText("local-file-name")).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it("sends only selected Ready fields and confirms the identical lost import once", async () => {
  const { api, team, request, posts, handle, onImported } = await mount();
  const execute = request.getMockImplementation()!;
  fireEvent.click(screen.getByRole("radio", { name: "OpenSSH configuration" }));
  upload("OpenSSH configuration");
  await screen.findByText("Review OpenSSH candidates");
  expect(screen.getByText("Blocked")).toBeTruthy();
  expect(screen.queryByText("Select candidate 2")).toBeNull();
  expect(screen.getByRole("button", { name: "Import 0 hosts" }).hasAttribute("disabled")).toBe(true);
  click("Select candidate 3");
  click("Select candidate 1");
  click("Deselect candidate 1");
  request.mockImplementationOnce(async (...args) => {
    await execute(...args);
    throw new RequestFailure("response_lost", 0, true);
  });
  click("Import 1 host");
  await screen.findByText("Import outcome unknown");
  expect(posts()).toHaveLength(1);
  expect(posts()[0]![2]!.body).toMatchObject({ rows: [{ ...fields, name: "Another" }] });
  expect(JSON.stringify(posts())).not.toContain("local-file-name");
  expect(handle.current?.hasPending()).toBe(true);
  expect(onImported).not.toHaveBeenCalled();
  click("Confirm original import");
  const receipt = await screen.findByText(/Import confirmed for 1 host/);
  await waitFor(() => expect(document.activeElement).toBe(receipt));
  expect(posts()).toHaveLength(2);
  expect(posts()[1]![2]!.key).toBe(posts()[0]![2]!.key);
  expect(posts()[1]![2]!.body).toBe(posts()[0]![2]!.body);
  expect(handle.current?.hasPending()).toBe(false);
  expect(onImported).toHaveBeenCalledOnce();
  const hosts = (await api.list(team, "hosts")).items.filter((row) => row.data.fields.name === "Another");
  expect(hosts).toHaveLength(1);
  const logins = (await api.list(team, "access-profiles")).items;
  expect(logins.find((row) => row.id === hosts[0]!.data.fields.default_profile)?.data.fields)
    .toMatchObject({ host: hosts[0]!.id, username: fields.username, route: 0 });
});

it("clears unconfirmed rows when their team is replaced", async () => {
  const { request, handle, switchTeam, posts } = await mount();
  upload("CSV file");
  await screen.findByText("Review CSV rows");
  request.mockRejectedValueOnce(new RequestFailure("response_lost", 0, true));
  click("Import 1 host");
  await screen.findByText("Import outcome unknown");
  switchTeam();
  expect(handle.current?.hasPending()).toBe(false);
  expect(screen.queryByText("Confirm original import")).toBeNull();
  expect(screen.queryByText("Direct")).toBeNull();
  expect(posts()).toHaveLength(1);
});
