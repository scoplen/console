// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountApp } from "~/components/console/account-sign-in-view";
import { createDemoWorkspace } from "~/lib/dev-demo";
import { LocaleProvider } from "~/lib/locale";
import { AccountClient, type PasswordLogin } from "~/lib/protocol/account";
import { AccountFailure } from "~/lib/protocol/account-http";
import { sharedBrowser } from "~/lib/protocol/browser-shared";
import { AppearanceProvider } from "~/lib/theme";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const button = (name: string) => screen.getByRole("button", { name });

function mount(options: { login?: PasswordLogin; binding?: boolean; embedded?: boolean } = {}) {
  const client = new AccountClient("https://console.example", options.login ?? { run: vi.fn() });
  render(
    <AppearanceProvider>
      <LocaleProvider initial="en">
        <AccountApp
          origin={client.origin}
          client={client}
          shared={sharedBrowser}
          demoWorkspace={options.login ? undefined : createDemoWorkspace()}
          bindingAttempt={options.binding ? "setup" : undefined}
          teamHost={options.embedded
            ? options.binding
              ? { kind: "binding", origin: "https://hosting.example.test", notify: vi.fn() }
              : { kind: "management" }
            : undefined}
          invalidLink={false}
        />
      </LocaleProvider>
    </AppearanceProvider>,
  );
  return client;
}

it.each([false, true])("keeps embedded sign-in on the deployment without Console links (binding %s)", (binding) => {
  mount({ binding, embedded: true, login: { run: vi.fn() } });
  expect(screen.getByText("console.example")).toBeTruthy();
  expect(screen.getByRole("heading", { name: binding ? "Sign in as an Owner" : "Sign in to your teams" })).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByLabelText("Username")).toBeTruthy();
  expect(screen.getByLabelText("Account password")).toBeTruthy();
});

it("keeps cancellation available while the password worker is running and clears its input", async () => {
  let signal!: AbortSignal;
  let input!: Uint8Array;
  mount({
    login: {
      run: async (_origin, _username, bytes, abort) => {
        input = bytes;
        signal = abort;
        return new Promise((_, reject) => {
          abort.addEventListener("abort", () => reject(new AccountFailure("login", "session_changed")));
        });
      },
    },
  });
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "qa.owner" } });
  const password = screen.getByLabelText("Account password") as HTMLInputElement;
  fireEvent.change(password, { target: { value: "temporary" } });
  await act(async () => { fireEvent.click(button("Sign in")); });
  expect(password.value).toBe("");
  expect(password.matches(":disabled")).toBe(true);
  const cancel = button("Cancel and clear this tab");
  expect(document.activeElement).toBe(cancel);
  expect(cancel.matches(":disabled")).toBe(false);
  await act(async () => { fireEvent.click(cancel); });
  expect(signal.aborted).toBe(true);
  expect(input.every((byte) => byte === 0)).toBe(true);
  expect(screen.getByText(/Sign-in cancelled/)).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  expect(button("Sign in").matches(":disabled")).toBe(false);
});

it.each([false, true])("keeps local lock available and ignores a late logout while binding is %s", async (binding) => {
  const client = mount({ binding });
  let reject!: (error: AccountFailure) => void;
  vi.spyOn(client, "signOut").mockImplementationOnce(() =>
    new Promise<void>((_, fail) => { reject = fail; }),
  );
  await act(async () => {});
  await act(async () => { fireEvent.click(button("Sign out")); });
  const lock = button(binding ? "Lock" : "Lock this tab");
  expect(lock.matches(":disabled")).toBe(false);
  await act(async () => { fireEvent.click(lock); });
  await act(async () => { reject(new AccountFailure("logout", "response_lost", 0, true)); });
  expect(screen.getByText(/locked locally/)).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(button("Sign in").matches(":disabled")).toBe(false);
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
});

it("waits for the server delay before a new password attempt", async () => {
  vi.useFakeTimers();
  const run = vi.fn<PasswordLogin["run"]>().mockRejectedValue(
    new AccountFailure("options", "auth.rate_limited", 429, false, true, "", 4),
  );
  mount({ login: { run } });
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "qa.owner" } });
  fireEvent.change(screen.getByLabelText("Account password"), { target: { value: "temporary" } });
  await act(async () => { fireEvent.click(button("Sign in")); });
  expect(screen.getByText(/Wait 4 seconds/)).toBeTruthy();
  expect(button("Sign in").matches(":disabled")).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
  expect(button("Sign in").matches(":disabled")).toBe(false);
  expect(screen.getByText(/start a new sign-in now/)).toBeTruthy();
  expect(run).toHaveBeenCalledTimes(1);
});

it.each([false, true])("respects sign-out Retry-After without retrying while binding is %s", async (binding) => {
  vi.useFakeTimers();
  const client = mount({ binding });
  const signOut = vi.spyOn(client, "signOut").mockRejectedValue(
    new AccountFailure("logout", "auth.rate_limited", 429, false, true, "", 12),
  );
  vi.spyOn(client, "authenticated", "get").mockReturnValue(true);
  vi.spyOn(client, "blocked", "get").mockImplementation(() => signOut.mock.calls.length > 0);
  vi.spyOn(client, "logoutExpiresAt", "get").mockReturnValue(Date.now() + 30_000);
  await act(async () => {});
  await act(async () => { fireEvent.click(button("Sign out")); });
  expect(screen.getByText(/Wait 12 seconds/)).toBeTruthy();
  expect(button(binding ? "Lock" : "Lock this tab").matches(":disabled")).toBe(false);
  await act(async () => { await vi.advanceTimersByTimeAsync(11_999); });
  expect(button("Retry sign out").matches(":disabled")).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(button("Retry sign out").matches(":disabled")).toBe(false);
  expect(screen.getByText(/retry sign out now/)).toBeTruthy();
  expect(signOut).toHaveBeenCalledTimes(1);
});

it("ends the explicit retry prompt at access expiry without a background request", async () => {
  vi.useFakeTimers();
  const client = mount();
  const expires = Date.now() + 30_000;
  vi.spyOn(client, "authenticated", "get").mockReturnValue(true);
  const signOut = vi.spyOn(client, "signOut").mockRejectedValue(
    new AccountFailure("logout", "response_lost", 0, true),
  );
  vi.spyOn(client, "blocked", "get").mockImplementation(() => signOut.mock.calls.length > 0);
  vi.spyOn(client, "logoutState", "get").mockImplementation(() =>
    Date.now() >= expires ? "expired" : "uncertain",
  );
  vi.spyOn(client, "logoutExpiresAt", "get").mockReturnValue(expires);
  await act(async () => {});
  await act(async () => { fireEvent.click(button("Sign out")); });
  expect(document.activeElement).toBe(screen.getByText(/choose Retry sign out/));
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(document.activeElement).toBe(screen.getByText(/retry window has expired/));
  expect(button("Retry sign out").matches(":disabled")).toBe(true);
  expect(button("Lock this tab").matches(":disabled")).toBe(false);
  expect(signOut).toHaveBeenCalledTimes(1);
});
