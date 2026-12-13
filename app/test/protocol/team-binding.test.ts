// @vitest-environment node
// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { approveTeamBinding, reviewTeamBinding } from "~/lib/protocol/team-binding";
import { RequestFailure, type AccountTransport } from "~/lib/protocol/team";
import { test } from "~/test/node-test-shim";

const origin = "https://team.example.test";
const attempt = "019a0000-0000-7000-8000-000000000001";
const org = "019a0000-0000-7000-8000-000000000002";
const path = `/api/v1/orgs/${org}/hosting/team-bindings/${attempt}`;
const pending = {
  id: attempt,
  hosting_origin: "https://hosting.example.test",
  deployment_origin: origin,
  allocation_id: "team-a",
  hosting_tenant_id: "tenant-a",
  status: "pending" as const,
  expires_at: "2025-10-20T05:08:11.36Z",
};

test("reviews, approves, and checks the same native attempt with empty bounded requests", async () => {
  const calls: unknown[] = [];
  const transport: AccountTransport = {
    origin,
    async request(method, url, options) {
      calls.push({ method, url, options });
      return {
        etag: null,
        value: {
          ...pending,
          status: method === "POST" ? "approved" : calls.length === 3 ? "redeemed" : "pending",
        },
      };
    },
  };
  const reviewed = await reviewTeamBinding(transport, org, attempt);
  assert.deepEqual(reviewed, pending);
  assert.equal((await approveTeamBinding(transport, org, reviewed)).status, "approved");
  assert.equal((await reviewTeamBinding(transport, org, attempt, reviewed)).status, "redeemed");
  assert.deepEqual(calls, [
    { method: "GET", url: path, options: { maximum: 4_096 } },
    { method: "POST", url: path + "/approve", options: { maximum: 4_096 } },
    { method: "GET", url: path, options: { maximum: 4_096 } },
  ]);
});

test("rejects unexpected origins, identifiers, expiry, extra fields, and context changes", async () => {
  for (const value of [
    { ...pending, id: org },
    { ...pending, hosting_origin: "https://hosting.example.test/" },
    { ...pending, deployment_origin: "https://other.example.test" },
    { ...pending, allocation_id: "Foreign!" },
    { ...pending, expires_at: "2025-10-20T05:08:11.360Z" },
    { ...pending, unexpected: true },
  ]) {
    const transport: AccountTransport = { origin, async request() { return { value, etag: null }; } };
    await assert.rejects(reviewTeamBinding(transport, org, attempt),
      (error) => error instanceof RequestFailure && error.code === "invalid_response" && !error.changed);
  }
  for (const value of [pending, { ...pending, status: "approved", hosting_tenant_id: "other" }]) {
    const transport: AccountTransport = { origin, async request() { return { value, etag: null }; } };
    await assert.rejects(approveTeamBinding(transport, org, pending),
      (error) => error instanceof RequestFailure && error.code === "invalid_response" && error.changed);
  }
});

test("an approved or redeemed binding cannot regress on a status read", async () => {
  const approved = { ...pending, status: "approved" as const };
  const redeemed = { ...pending, status: "redeemed" as const };
  for (const [previous, value] of [
    [approved, pending],
    [redeemed, pending],
    [redeemed, approved],
  ] as const) {
    const transport: AccountTransport = { origin, async request() { return { value, etag: null }; } };
    await assert.rejects(reviewTeamBinding(transport, org, attempt, previous),
      (error) => error instanceof RequestFailure && error.code === "invalid_response" && !error.changed);
  }
});
