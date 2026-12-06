// SPDX-License-Identifier: Apache-2.0
import { useEffect, useMemo, useState } from "react";
import { OperatorView } from "~/components/console/operator-view";
import { clearBootSetupToken, getBootEntry } from "~/lib/boot-entry";
import { OperatorClient } from "~/lib/protocol/operator";

export default function OperatorConsoleRoute() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  const entry = useMemo(() => {
    if (!ready) return { kind: "operator" as const, invalidLink: false };
    return getBootEntry();
  }, [ready]);

  const client = useMemo(() => {
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://console.scoplen.internal";
    const setupToken =
      entry.kind === "operator" ? entry.setupToken : undefined;
    const instance = new OperatorClient(origin, setupToken);
    if (ready) clearBootSetupToken();
    return instance;
  }, [ready, entry]);

  const unavailable =
    !ready || typeof window === "undefined"
      ? undefined
      : window.location.protocol !== "https:"
        ? "Open this console at its configured HTTPS address. Passkeys and session credentials require HTTPS."
        : !window.isSecureContext ||
            !window.PublicKeyCredential ||
            !crypto.subtle ||
            !navigator.locks
          ? "This browser does not support the passkey and browser-key features required by this console. Use a current browser over HTTPS."
          : undefined;

  return (
    <OperatorView
      client={client}
      invalidLink={entry.invalidLink}
      unavailable={unavailable}
    />
  );
}
