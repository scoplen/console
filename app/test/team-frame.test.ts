// SPDX-License-Identifier: AGPL-3.0-only
import { expect, it, vi } from "vitest";
import { consoleEntry } from "~/lib/protocol/entry";
import { waitForTeamHost, type TeamHost } from "~/lib/team-frame";

const origin = "https://hosting.example.test";
const deployment = "https://team.example.test";
const id = "019a0000-0000-7000-8000-000000000001";
const binding = { type: "scoplen.team-binding.probe", attempt_id: id };
const management = { type: "scoplen.team-management.probe" };

function connect(path: string, referrer = origin + "/") {
  const events = new EventTarget();
  const postMessage = vi.fn();
  const frame = {
    top: { postMessage },
    location: { origin: deployment },
    document: { referrer },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  } as unknown as Window;
  const start = vi.fn<(host: TeamHost) => void>();
  const entry = consoleEntry(new URL(path, deployment), vi.fn());
  waitForTeamHost(frame, entry, start);
  function probe(data: unknown, from = origin, source = frame.top) {
    events.dispatchEvent(new MessageEvent("message", { data, origin: from, source }));
  }
  return { start, probe, postMessage };
}

it("accepts only a single matching top-level probe and reports approval without account fields", () => {
  const { start, probe, postMessage } = connect("/bind-team#" + id);
  probe(binding, "https://other.example.test");
  probe(binding, origin, window);
  probe({ ...binding, attempt_id: id.slice(0, -1) + "2" });
  probe({ ...binding, tenant: "tenant-a" });
  probe(management);
  expect(start).not.toHaveBeenCalled();
  expect(postMessage).not.toHaveBeenCalled();
  probe(binding);
  probe(binding);
  expect(start).toHaveBeenCalledOnce();
  const host = start.mock.calls[0]![0];
  if (host.kind !== "binding") throw new Error("Expected a binding frame.");
  const approved = {
    id,
    hosting_origin: origin,
    deployment_origin: deployment,
    allocation_id: "team-a",
    hosting_tenant_id: "tenant-a",
    expires_at: "2025-10-20T05:08:11.36Z",
    status: "approved" as const,
  };
  host.notify({ ...approved, status: "pending" });
  host.notify({ ...approved, id: id.slice(0, -1) + "2" });
  host.notify({ ...approved, hosting_origin: "https://other.example.test" });
  expect(postMessage.mock.calls).toEqual([
    [{ type: "scoplen.team-binding.ready", attempt_id: id }, origin],
  ]);
  host.notify(approved);
  host.notify({ ...approved, status: "redeemed" });
  expect(postMessage.mock.calls.slice(1)).toEqual([
    [{ type: "scoplen.team-binding.approved", attempt_id: id }, origin],
    [{ type: "scoplen.team-binding.approved", attempt_id: id }, origin],
  ]);
});

it("treats management as a separate handshake without a binding channel", () => {
  const { start, probe, postMessage } = connect("/manage-team");
  probe(binding);
  probe({ ...management, attempt_id: id });
  expect(start).not.toHaveBeenCalled();
  probe(management);
  expect(start.mock.calls).toEqual([[{ kind: "management" }]]);
  expect(postMessage.mock.calls).toEqual([[{ type: "scoplen.team-management.ready" }, origin]]);
});

it.each([
  ["/", origin + "/"],
  ["/setup", origin + "/"],
  ["/operator", origin + "/"],
  ["/join-team", origin + "/"],
  ["/manage-team?demo=1", origin + "/"],
  ["/manage-team#" + id, origin + "/"],
  ["/manage-team", ""],
  ["/manage-team", "http://hosting.example.test/"],
  ["/manage-team", deployment + "/"],
  ["/manage-team", origin + "/other"],
  ["/bind-team", origin + "/"],
  ["/bind-team#" + id, ""],
])("does not embed %s from %s", (path, referrer) => {
  const { start, probe, postMessage } = connect(path, referrer);
  probe(management);
  probe(binding);
  expect(start).not.toHaveBeenCalled();
  expect(postMessage).not.toHaveBeenCalled();
});
