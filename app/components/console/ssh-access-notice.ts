// SPDX-License-Identifier: AGPL-3.0-only
import { useLocale } from "~/lib/locale";

export function useSshAccessNotice() {
  const { t } = useLocale();
  return t(
    "A Host that trusts the CA may accept new SSH or SFTP connections until the certificate expires or the Host applies a KRL listing it via RevokedKeys. Neither expiry nor a KRL closes existing direct connections. Check managed sessions separately at the Gateway.",
    "信任此 CA 的主机仍可能接受新的 SSH 或 SFTP 连接，直到证书到期，或主机通过 RevokedKeys 应用含该证书的 KRL。证书到期和更新 KRL 都不会断开现有直连。请在网关单独检查托管会话。",
  );
}
