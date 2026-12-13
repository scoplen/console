// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SnippetEditor, SnippetPanel } from "~/components/console/snippets-panel";
import { FormField } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { createDemoWorkspace } from "~/lib/dev-demo";
import { LocaleProvider } from "~/lib/locale";
import { RequestFailure } from "~/lib/protocol/team";

afterEach(cleanup);

async function mount(language: "en" | "zh-Hans" = "en") {
  const { api } = createDemoWorkspace();
  const account = (await api.profile()).id;
  const organization = (await api.organizations()).items[0]!.id;
  const request = vi.spyOn(api.transport, "request");
  render(
    <LocaleProvider initial={language}>
      <SnippetPanel
        teamApi={api}
        account={account}
        organization={organization}
        disabled={false}
        handle={{ current: null }}
        onBusy={vi.fn()}
      />
    </LocaleProvider>,
  );
  await screen.findByRole("article");
  return request;
}

const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const fill = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });

function choose(name: string, key: string) {
  click(name);
  fireEvent.keyDown(screen.getByRole("listbox"), { key });
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Enter" });
}

it("keeps existing IDs and descriptions when associating hints and errors", () => {
  render(
    <FormField label="Name" hint="Choose a name." error="Name required">
      <Input id="explicit-name" aria-describedby="original" />
    </FormField>,
  );
  const input = screen.getByLabelText("Name");
  expect(input.id).toBe("explicit-name");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(input.getAttribute("aria-describedby")?.split(" ")).toEqual([
    "original",
    screen.getByRole("alert").id,
    screen.getByText("Choose a name.").id,
  ]);
});

it("labels and focuses added fields and clears defaults for Secret variables", async () => {
  const request = await mount();
  click("Create Snippet");
  expect(document.activeElement).toBe(screen.getByLabelText("Name"));
  fill("Name", "Databases");
  fill("Template", "Version {{kind}}");
  click("Add variable");
  expect(document.activeElement).toBe(screen.getByLabelText("Variable name"));
  fill("Variable name", "kind");
  fireEvent.click(screen.getByLabelText("Set default"));
  fill("Default", "temporary");
  choose("Type Text", "End");
  expect(screen.queryByLabelText("Default")).toBeNull();
  click("Add variable");
  choose("Type Text", "c");
  click("Add choice");
  expect(document.activeElement).toBe(screen.getByLabelText("Choice 2"));
  click("Remove choice 2");
  expect(document.activeElement).toBe(button("Add choice"));
  fireEvent.click(screen.getAllByRole("button", { name: "Remove variable" })[1]!);
  expect(document.activeElement).toBe(button("Add variable"));
  click("Add tag");
  expect(document.activeElement).toBe(screen.getByLabelText("Tag 1"));
  click("Remove tag 1");
  expect(document.activeElement).toBe(button("Add tag"));
  click("Save Snippet");
  const notice = await screen.findByText("Snippet saved.");
  await waitFor(() => expect(document.activeElement).toBe(notice));
  const posted = request.mock.calls.find(([method]) => method === "POST");
  expect(posted?.[2]?.body).toMatchObject({
    data: { fields: { variables: { kind: { kind: 4 } } } },
  });
  expect(JSON.stringify(posted?.[2]?.body)).not.toContain("temporary");
});

it("focuses the detail heading and announces stale edits before a fresh review", async () => {
  const request = await mount();
  click("View");
  const block = await screen.findByRole("region", { name: "Template" });
  expect(block.tabIndex).toBe(0);
  expect(document.activeElement).toBe(block.previousElementSibling);
  click("Edit");
  await screen.findByRole("heading", { name: "Edit Snippet" });
  fill("Name", "Changed");
  request.mockRejectedValueOnce(new RequestFailure("organization.precondition_failed", 412));
  click("Save Snippet");
  const error = await screen.findByRole("alert");
  await waitFor(() => expect(error.contains(document.activeElement)).toBe(true));
  expect(button("Edit").hasAttribute("disabled")).toBe(true);
  click("Refresh and review");
  await screen.findByRole("article");
  expect(request.mock.calls.filter(([method]) => method === "PUT")).toHaveLength(1);
  expect(button("Edit").hasAttribute("disabled")).toBe(false);
});

it("waits for the editor to become writable before focusing its first field", () => {
  const props = {
    initial: { name: "Release", template: "Build" },
    onSave: vi.fn(),
    onCancel: vi.fn(),
  };
  const view = render(<SnippetEditor {...props} disabled />);
  view.rerender(<SnippetEditor {...props} disabled={false} />);
  expect(document.activeElement).toBe(screen.getByLabelText("Name"));
  screen.getByLabelText("Template").focus();
  view.rerender(<SnippetEditor {...props} disabled />);
  view.rerender(<SnippetEditor {...props} disabled={false} />);
  expect(document.activeElement).not.toBe(screen.getByLabelText("Name"));
});

it("retains a lost create until an explicit same-intent confirmation", async () => {
  const request = await mount();
  click("Create Snippet");
  fill("Name", "Version");
  fill("Template", "Version text");
  request.mockRejectedValueOnce(new RequestFailure("invalid_response", 201, true));
  click("Save Snippet");
  await screen.findByRole("heading", { name: "Original Snippet operation retained" });
  const creations = () => request.mock.calls.filter(([method]) => method === "POST");
  expect(creations()).toHaveLength(1);
  click("Refresh and review");
  await screen.findByRole("article");
  expect(creations()).toHaveLength(1);
  click("Confirm original creation");
  await screen.findByText("Original Snippet creation confirmed.");
  expect(creations()).toHaveLength(2);
  expect(creations()[0]).toEqual(creations()[1]);
});

it("keeps Chinese validation local and allows abandoning the draft", async () => {
  const request = await mount("zh-Hans");
  click("创建片段");
  fill("名称", "版本");
  fill("模板", "{{version}}");
  click("添加变量");
  fill("变量名称", "version");
  choose("类型 文本", "ArrowDown");
  fireEvent.click(screen.getByLabelText("设置默认值"));
  fill("默认值", "01");
  click("保存片段");
  expect(screen.getByRole("alert").textContent).toContain("尚未发送请求");
  expect(request.mock.calls.map(([method]) => method)).toEqual(["GET"]);
  click("取消");
  const dialog = screen.getByRole("dialog");
  expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "取消" }));
  click("继续");
  await waitFor(() => expect(document.activeElement).toBe(button("创建片段")));
});
