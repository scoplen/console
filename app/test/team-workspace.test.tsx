// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TeamWorkspace } from "~/components/console/team-workspace";
import { createDemoWorkspace } from "~/lib/dev-demo";
import { LocaleProvider } from "~/lib/locale";
import { RequestFailure, TeamApi } from "~/lib/protocol/team";
import { AppearanceProvider } from "~/lib/theme";

afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const confirm = (name: string) =>
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));
const create = () => within(screen.getByRole("main")).getByRole("button", { name: "Create" });

async function mount() {
  const { api: other, username } = createDemoWorkspace();
  await other.profile();
  const team = (await other.organizations()).items[0]!.id;
  const host = (await other.list(team, "hosts")).items[0]!;
  const transport = { ...other.transport, request: vi.fn(other.transport.request) };
  const api = new TeamApi(transport);
  const shared = {
    invitations: { generate: vi.fn(), parse: vi.fn() },
    rules: { generate: vi.fn() },
    csv: { parse: vi.fn() },
    openssh: { parse: vi.fn() },
  };
  render(
    <AppearanceProvider>
      <LocaleProvider initial="en">
        <TeamWorkspace
          api={api}
          shared={shared}
          username={username}
          session={{ busy: false, expired: false, blocked: false, message: "" }}
          onLock={vi.fn()}
          onSignOut={vi.fn()}
        />
      </LocaleProvider>
    </AppearanceProvider>,
  );
  const selector = screen.getByRole("button", { name: /Current team/ });
  await waitFor(() => expect(selector.hasAttribute("disabled")).toBe(false));
  fireEvent.keyDown(selector, { key: "ArrowDown" });
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Enter" });
  await screen.findByRole("button", { name: "Edit prod-api-01" });
  return { transport, other, team, host, shared };
}

it("keeps the team selector outside the menu and restores focus on Escape", async () => {
  await mount();
  const menu = button("Menu");
  const panel = document.getElementById(menu.getAttribute("aria-controls")!)!;
  expect(panel.contains(screen.getByRole("button", { name: /Current team/ }))).toBe(false);
  expect(menu.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(menu);
  expect(menu.getAttribute("aria-expanded")).toBe("true");
  const settings = within(panel).getByRole("button", { name: "Team settings" });
  settings.focus();
  fireEvent.keyDown(settings, { key: "Escape" });
  expect(menu.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(menu);
  fireEvent.click(menu);
  click("Member groups");
  await screen.findByText("SRE On-Call");
  expect(menu.getAttribute("aria-expanded")).toBe("false");
});
