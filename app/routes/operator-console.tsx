// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState } from "react";
import { OperatorView } from "~/components/console/operator-view";
import { clearBootSetupToken, getBootEntry } from "~/lib/boot-entry";
import { useLocale } from "~/lib/locale";
import { OperatorClient } from "~/lib/protocol/operator";

export default function OperatorConsoleRoute() {
  const { t } = useLocale();
  const [{ client, invalidLink }] = useState(() => {
    const entry = getBootEntry();
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://console.scoplen.internal";
    const setupToken =
      entry.kind === "operator" ? entry.setupToken : undefined;
    return {
      client: new OperatorClient(origin, setupToken),
      invalidLink: entry.invalidLink,
    };
  });

  useEffect(clearBootSetupToken, []);

  const unavailable =
    typeof window === "undefined"
      ? undefined
      : window.location.protocol !== "https:"
        ? t(
            "Open the configured HTTPS address for this console. Passkeys and sessions require HTTPS.",
            "请通过控制台配置的 HTTPS 地址访问。通行密钥和会话均需要 HTTPS。",
          )
        : !window.isSecureContext ||
            !window.PublicKeyCredential ||
            !crypto.subtle ||
            !navigator.locks
          ? t(
              "Use a current browser with passkey and browser-key support over HTTPS.",
              "请使用支持通行密钥和浏览器密钥的新版浏览器，通过 HTTPS 访问。",
            )
          : undefined;

  return (
    <OperatorView
      client={client}
      invalidLink={invalidLink}
      unavailable={unavailable}
    />
  );
}
