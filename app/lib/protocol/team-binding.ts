// SPDX-License-Identifier: AGPL-3.0-only
import { canonicalOrigin } from "./account-proof";
import {
  hostedTeamBindingConsolePath,
  type HostedTeamBindingAttempt,
} from "./generated/api";
import { RequestFailure, type AccountTransport } from "./team";
import { object, text, uuid } from "./wire";

const attemptLifetimeMs = 300_000;

export function takeTeamBindingFragment(
  url: URL,
  replace: (path: string) => void,
): string {
  const entry = url.origin + hostedTeamBindingConsolePath;
  if (url.href !== entry) replace(hostedTeamBindingConsolePath);
  if (url.protocol !== "https:" || url.href !== entry + url.hash) {
    throw new Error("Invalid team binding link.");
  }
  return uuid(url.hash.slice(1));
}

function identifier(value: unknown) {
  const result = text(value);
  if (!/^[a-z0-9][a-z0-9_-]{0,95}$/.test(result)) {
    throw new Error("Invalid hosting identifier.");
  }
  return result;
}

function expiryFor(attempt: string): string {
  const createdAt = parseInt(attempt.slice(0, 8) + attempt.slice(9, 13), 16);
  const iso = new Date(createdAt + attemptLifetimeMs).toISOString();
  if (iso.length !== 24) throw new Error("Invalid binding expiry.");
  return iso.replace(/(\.[0-9]*[1-9])0+Z$/, "$1Z").replace(/\.000Z$/, "Z");
}

async function requestBinding(
  transport: AccountTransport,
  organization: string,
  attempt: string,
  method: "GET" | "POST",
  previous?: HostedTeamBindingAttempt,
): Promise<HostedTeamBindingAttempt> {
  const id = uuid(attempt);
  const path = `/api/v1/orgs/${uuid(organization)}/hosting/team-bindings/${id}`;
  const approval = method === "POST";
  const reply = await transport.request(method, approval ? `${path}/approve` : path, {
    maximum: 4_096,
  });
  try {
    const item = object(reply.value);
    const hostingOrigin = canonicalOrigin(text(item.hosting_origin));
    const deploymentOrigin = canonicalOrigin(text(item.deployment_origin));
    const allocationId = identifier(item.allocation_id);
    const tenantId = identifier(item.hosting_tenant_id);
    const expiresAt = expiryFor(id);
    const status = item.status;
    if (
      Object.keys(item).length !== 7 ||
      reply.etag !== null ||
      item.id !== id ||
      item.expires_at !== expiresAt ||
      hostingOrigin.length > 253 ||
      deploymentOrigin.length > 253 ||
      deploymentOrigin !== transport.origin ||
      (status !== "approved" && status !== "redeemed" &&
        (approval || status !== "pending")) ||
      (previous?.status === "approved" && status === "pending") ||
      (previous?.status === "redeemed" && status !== "redeemed") ||
      (previous && (previous.id !== id ||
        previous.hosting_origin !== hostingOrigin ||
        previous.deployment_origin !== deploymentOrigin ||
        previous.allocation_id !== allocationId ||
        previous.hosting_tenant_id !== tenantId ||
        previous.expires_at !== expiresAt))
    ) {
      throw new Error("Mismatched team binding attempt.");
    }
    return {
      id,
      hosting_origin: hostingOrigin,
      deployment_origin: deploymentOrigin,
      allocation_id: allocationId,
      hosting_tenant_id: tenantId,
      expires_at: expiresAt,
      status,
    };
  } catch {
    throw new RequestFailure("invalid_response", 200, approval);
  }
}

export function reviewTeamBinding(
  transport: AccountTransport,
  organization: string,
  attempt: string,
  previous?: HostedTeamBindingAttempt,
) {
  return requestBinding(transport, organization, attempt, "GET", previous);
}

export function approveTeamBinding(
  transport: AccountTransport,
  organization: string,
  reviewed: HostedTeamBindingAttempt,
) {
  return requestBinding(transport, organization, reviewed.id, "POST", reviewed);
}
