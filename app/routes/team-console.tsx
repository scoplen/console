// SPDX-License-Identifier: Apache-2.0
import { useEffect, useMemo, useState } from "react";
import { AccountApp } from "~/components/console/account-sign-in-view";
import { getBootEntry } from "~/lib/boot-entry";
import { AccountClient } from "~/lib/protocol/account";
import { sharedBrowser } from "~/lib/protocol/browser-shared";
import { PasswordWorkerLogin } from "~/lib/protocol/password-worker-client";
import { passwordWorkerFactory } from "~/lib/protocol/password-worker-factory";
import type { TeamApi } from "~/lib/protocol/team";
import workerUrl from "~/lib/protocol/password-worker?worker&url";
import type { TeamHost } from "~/lib/team-frame";

export default function TeamConsoleRoute() {
  return <TeamConsolePage />;
}

export function TeamConsolePage({ teamHost }: { teamHost?: TeamHost }) {
  const [ready, setReady] = useState(false);
  const [demo, setDemo] = useState<{ api: TeamApi; username: string }>();
  const [entry] = useState(getBootEntry);
  const bindingAttempt =
    entry.kind === "binding" ? (entry.attempt ?? null) : undefined;

  useEffect(() => {
    setReady(true);
    if (
      import.meta.env.DEV &&
      entry.kind === "account" &&
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("demo") === "1"
    ) {
      void import("~/lib/dev-demo").then((mod) => {
        setDemo(mod.createDemoWorkspace());
      });
    }
  }, [entry.kind]);

  const unavailable: "https" | "browser" | undefined = !ready
    ? undefined
    : window.location.protocol !== "https:"
      ? "https"
      : !window.isSecureContext ||
          !crypto.subtle ||
          !navigator.locks ||
          !window.Worker ||
          !window.WebAssembly ||
          !window.structuredClone ||
          !String.prototype.isWellFormed
        ? "browser"
        : undefined;

  const client = useMemo(() => {
    if (!ready || unavailable || bindingAttempt === null) return undefined;
    return new AccountClient(
      window.location.origin,
      new PasswordWorkerLogin(
        passwordWorkerFactory(workerUrl, window.location.origin),
      ),
    );
  }, [ready, unavailable, bindingAttempt]);

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://console.scoplen.internal";

  return (
    <AccountApp
      client={client}
      origin={origin}
      shared={sharedBrowser}
      initialTarget={entry.kind === "account" ? entry.target : undefined}
      bindingAttempt={bindingAttempt}
      teamHost={teamHost}
      invalidLink={entry.invalidLink}
      unavailable={demo ? undefined : unavailable}
      demoWorkspace={demo}
    />
  );
}
