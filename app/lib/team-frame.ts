// SPDX-License-Identifier: AGPL-3.0-only
import { canonicalOrigin } from "./protocol/account-proof";
import type { ConsoleEntry } from "./protocol/entry";
import type { HostedTeamBindingAttempt } from "./protocol/generated/api";

export type BindingHost = {
  kind: "binding";
  origin: string;
  notify: (result: HostedTeamBindingAttempt) => void;
};

export type TeamHost = BindingHost | { kind: "management" };

// The Server restricts all ancestors to the configured hosting origin. The
// top-level page owns the request, even when it uses an intermediary frame.
export function waitForTeamHost(
  frame: Window,
  entry: ConsoleEntry,
  start: (host: TeamHost) => void,
) {
  const host = frame.top;
  if (!host || host === frame || entry.invalidLink) return;
  if (entry.kind !== "management" && (entry.kind !== "binding" || !entry.attempt)) return;
  const id = entry.kind === "binding" ? entry.attempt : undefined;
  let origin: string;
  try {
    origin = canonicalOrigin(new URL(frame.document.referrer).origin);
    if (frame.document.referrer !== origin + "/" || frame.location.origin === origin) return;
  } catch {
    return;
  }
  const probe = (event: MessageEvent) => {
    if (event.source !== host || event.origin !== origin || event.ports.length) return;
    const data = event.data;
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    if (!id) {
      if (Object.keys(data).length !== 1 || data.type !== "scoplen.team-management.probe") return;
      frame.removeEventListener("message", probe);
      start({ kind: "management" });
      host.postMessage({ type: "scoplen.team-management.ready" }, origin);
      return;
    }
    if (Object.keys(data).length !== 2 ||
        data.type !== "scoplen.team-binding.probe" || data.attempt_id !== id) return;
    frame.removeEventListener("message", probe);
    start({
      kind: "binding",
      origin,
      notify(result) {
        if (result.id !== id || result.hosting_origin !== origin ||
            (result.status !== "approved" && result.status !== "redeemed")) return;
        host.postMessage({ type: "scoplen.team-binding.approved", attempt_id: id }, origin);
      },
    });
    host.postMessage({ type: "scoplen.team-binding.ready", attempt_id: id }, origin);
  };
  frame.addEventListener("message", probe);
}
