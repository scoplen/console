// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import process from "node:process";
import { text } from "node:stream/consumers";
import { pathToFileURL } from "node:url";

const origin = "https://example.com";

async function action(page, control, name, method, path, status, key) {
  const button = control.getByRole("button", { name, exact: true });
  const [reply] = await Promise.all([
    page.waitForResponse(
      (event) =>
        event.request().method() === method && event.url() === origin + path,
    ),
    key ? button.press(key) : button.click(),
  ]);
  console.log(`owner-console ${name} received HTTP ${reply.status()}`);
  assert.equal(reply.status(), status);
}

let checkpoint = "load fixture";
let browser;
try {
  const { port, pin, username, password, org, apiKey } = JSON.parse(
    await text(process.stdin),
  );
  assert(Number.isInteger(port) && port >= 1024 && port <= 65535);
  assert(/^[A-Za-z0-9+/]{43}=$/.test(pin));
  assert(/^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(org));
  assert(typeof username === "string" && typeof password === "string");
  assert(typeof apiKey === "string" && apiKey.length > 0);
  const module = process.env.SCOPLEN_ACCEPTANCE_PLAYWRIGHT_MODULE;
  const executablePath = process.env.SCOPLEN_ACCEPTANCE_CHROMIUM;
  assert(module && executablePath);
  const { chromium } = await import(pathToFileURL(module).href);
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: [
      "--disable-background-networking",
      "--no-proxy-server",
      `--host-resolver-rules=MAP example.com 127.0.0.1:${port}, MAP * ~NOTFOUND`,
      `--ignore-certificate-errors-spki-list=${pin}`,
    ],
  });
  checkpoint = "open the shipped Console";
  const context = await browser.newContext({
    locale: "en-US",
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  let pageErrors = 0;
  page.on("pageerror", () => pageErrors++);
  page.setDefaultTimeout(20_000);
  assert.equal((await page.goto(origin)).status(), 200);
  assert(await page.evaluate(() => globalThis.isSecureContext));

  checkpoint = "sign in as the Owner";
  await page.getByLabel(/^Username/).fill(username);
  await page.getByLabel("Account password", { exact: true }).fill(password);
  const [directory] = await Promise.all([
    page.waitForResponse(
      (event) =>
        event.request().method() === "GET" &&
        event.url() === origin + "/api/v1/orgs?limit=50",
    ),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ]);
  assert.equal(directory.status(), 200);
  await page.getByRole("button", { name: "Sign out", exact: true }).waitFor();
  checkpoint = "open the selected team's settings";
  const root = `/api/v1/orgs/${org}`;
  const { items } = await directory.json();
  const index = items.findIndex((item) => item.id === org);
  assert(index >= 0 && items[index].data.membership.roles.includes("owner"));
  const selector = page.getByRole("button", { name: /^Current team/ });
  await selector.click();
  const choices = page.getByRole("listbox", { name: "Current team" });
  await choices.getByRole("option").nth(index).click();
  await action(page, page, "Team settings", "GET", root, 200);
  const connection = page.getByRole("region", {
    name: "Organization connection",
  });
  const governance = page.getByRole("region", {
    name: "SSH certificate governance",
  });
  const settings = `${root}/auth-governance`;

  checkpoint = "review the active connection and empty requirement";
  await action(
    page,
    connection,
    "Read connection status",
    "GET",
    `${root}/auth-connection`,
    200,
  );
  await connection.getByText("Active connection", { exact: true }).waitFor();
  await action(
    page,
    governance,
    "Read governance status",
    "GET",
    settings,
    404,
  );
  const localPolicy = "Certificate issuance uses the team's local policy.";
  await governance.getByText(localPolicy, { exact: true }).waitFor();

  checkpoint = "enable EvenRel governance";
  await governance
    .getByRole("button", { name: "Review requirement" })
    .click();
  const key = governance.getByLabel("Dedicated EvenRel API key");
  await key.fill(apiKey);
  assert.equal(await key.getAttribute("type"), "password");
  await action(
    page,
    governance,
    "Require EvenRel",
    "PUT",
    settings,
    200,
  );
  await key.waitFor({ state: "hidden" });
  await governance
    .getByText(
      "Issuing or recovering a certificate requires a current EvenRel decision.",
      { exact: true },
    )
    .waitFor();

  checkpoint = "suspend the connection";
  await connection.getByRole("button", { name: "Review suspension" }).click();
  await action(
    page,
    connection,
    "Suspend connection",
    "POST",
    `${root}/auth-connection/suspend`,
    200,
  );
  await connection.getByText("The original suspension is confirmed.").waitFor();
  await action(
    page,
    connection,
    "Read connection status",
    "GET",
    `${root}/auth-connection`,
    200,
  );
  await connection.getByText("Suspended connection", { exact: true }).waitFor();
  await action(
    page,
    governance,
    "Read governance status",
    "GET",
    settings,
    200,
  );
  await governance
    .getByText(
      "EvenRel is still required. Review the connection and key to restore certificate issuance.",
      { exact: true },
    )
    .waitFor();

  checkpoint = "explicitly remove the requirement at narrow width";
  await page.setViewportSize({ width: 390, height: 844 });
  await governance
    .getByRole("button", { name: "Review removal" })
    .click();
  const confirm = governance.getByRole("button", {
    name: "Remove requirement",
    exact: true,
  });
  await confirm.focus();
  assert(
    await confirm.evaluate(
      (element) => element === globalThis.document.activeElement,
    ),
  );
  await action(
    page,
    governance,
    "Remove requirement",
    "DELETE",
    settings,
    204,
    "Enter",
  );
  await governance.getByText(localPolicy, { exact: true }).waitFor();
  assert(
    await page.getByRole("main").evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  );
  assert.equal(pageErrors, 0);
  console.log(
    "owner-console enabled governance, retained it during suspension and removed it explicitly",
  );
} catch (error) {
  const status = typeof error.actual === "number" ? ` (${error.actual})` : "";
  console.error(
    `owner-console failed to ${checkpoint}: ${error.name}${status}`,
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
}
