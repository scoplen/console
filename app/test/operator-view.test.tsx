// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { OperatorView } from "~/components/console/operator-view";
import { getBootEntry } from "~/lib/boot-entry";
import { LocaleProvider } from "~/lib/locale";
import { ConsoleFailure, OperatorClient } from "~/lib/protocol/operator";
import { encoded } from "~/lib/protocol/wire";
import { AppearanceProvider } from "~/lib/theme";
import SetupConsoleRoute from "~/routes/setup-console";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const action = (name: string) => within(screen.getByRole("main")).getByRole("button", { name });
const click = (name: string) => fireEvent.click(action(name));

it("opens the setup action on first mount and scrubs the setup fragment under Strict Mode", () => {
  window.history.replaceState(null, "", `/setup#token=${encoded(new Uint8Array(32))}`);
  render(
    <StrictMode>
      <AppearanceProvider>
        <LocaleProvider initial="zh-Hans"><SetupConsoleRoute /></LocaleProvider>
      </AppearanceProvider>
    </StrictMode>,
  );
  expect(window.location.hash).toBe("");
  expect(getBootEntry()).not.toHaveProperty("setupToken", expect.any(String));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("创建部署管理员通行密钥");
  expect(action("创建通行密钥")).toBeTruthy();
  window.history.replaceState(null, "", "/");
});

function mount(initial: "en" | "zh-Hans" = "en") {
  const client = new OperatorClient("https://operator.example");
  const signIn = vi.spyOn(client, "signIn").mockResolvedValue(undefined);
  const signOut = vi.spyOn(client, "signOut");
  const lock = vi.spyOn(client, "lock");
  vi.spyOn(client, "logoutState", "get").mockReturnValue("uncertain");
  vi.spyOn(client, "logoutExpiresAt", "get").mockReturnValue(Date.now() + 60_000);
  render(
    <AppearanceProvider>
      <LocaleProvider initial={initial}>
        <OperatorView client={client} invalidLink={false} />
      </LocaleProvider>
    </AppearanceProvider>,
  );
  return { signIn, signOut, lock };
}

it("allows immediate local Lock during sign out and ignores the late response", async () => {
  const { signIn, signOut, lock } = mount();
  let complete!: () => void;
  signOut.mockImplementationOnce(() => new Promise<void>((resolve) => { complete = resolve; }));
  click("Sign in with passkey");
  await screen.findByText("Signed in as a deployment Operator.");
  click("Sign out");
  fireEvent.click(screen.getByRole("button", { name: "Lock this tab" }));
  expect(lock).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/locked locally/)).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  click("Sign in with passkey");
  await screen.findByText("Signed in as a deployment Operator.");
  await act(async () => complete());
  expect(signIn).toHaveBeenCalledTimes(2);
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/server revoked/)).toBeNull();
  expect(action("Sign out")).toBeTruthy();
});

it("requires an explicit retry and accepts only confirmed sign out in Chinese", async () => {
  const { signOut } = mount("zh-Hans");
  signOut.mockRejectedValueOnce(new ConsoleFailure("logout", "response_lost", true))
    .mockResolvedValueOnce(undefined);
  click("使用通行密钥登录");
  await screen.findByText("你已作为部署管理员登录。");
  click("退出登录");
  await screen.findByText(/退出尚未确认/);
  expect(signOut).toHaveBeenCalledTimes(1);
  click("重试退出");
  await screen.findByText(/服务器已撤销此会话/);
  expect(signOut).toHaveBeenCalledTimes(2);
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
});

it("honors the server wait before enabling explicit sign-out retry", async () => {
  vi.useFakeTimers();
  const { signOut } = mount();
  signOut.mockRejectedValueOnce(new ConsoleFailure("logout", "auth.rate_limited", false, 12));
  await act(async () => { click("Sign in with passkey"); });
  await act(async () => { click("Sign out"); });
  await act(async () => { await vi.advanceTimersByTimeAsync(11_999); });
  expect(action("Retry sign out").hasAttribute("disabled")).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(action("Retry sign out").hasAttribute("disabled")).toBe(false);
  expect(screen.getByText(/retry sign out now/)).toBeTruthy();
  expect(signOut).toHaveBeenCalledTimes(1);
});

it("expires both retry buttons without making a request and keeps Lock available", async () => {
  vi.useFakeTimers();
  const { signOut } = mount();
  signOut.mockRejectedValueOnce(new ConsoleFailure("logout", "response_lost", true));
  await act(async () => { click("Sign in with passkey"); });
  await act(async () => { click("Sign out"); });
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(screen.getByText(/retry window has expired/)).toBeTruthy();
  const actions = screen.getAllByRole("button", { name: "Retry sign out" });
  expect(actions).toHaveLength(2);
  expect(actions.every((button) => button.hasAttribute("disabled"))).toBe(true);
  expect(screen.getByRole("button", { name: "Lock this tab" }).hasAttribute("disabled")).toBe(false);
  expect(signOut).toHaveBeenCalledTimes(1);
});
