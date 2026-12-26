// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { render, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AccountApp } from "~/components/console/account-sign-in-view";
import { OperatorView } from "~/components/console/operator-view";
import { AppearanceDialog } from "~/components/scoplen/appearance-dialog";
import { HostEgg } from "~/components/scoplen/host-egg";
import { Lockup } from "~/components/scoplen/lockup";
import { Mark } from "~/components/scoplen/mark";
import { LocaleProvider } from "~/lib/locale";
import { sharedBrowser } from "~/lib/protocol/browser-shared";
import { OperatorClient } from "~/lib/protocol/operator";
import { AppearanceProvider } from "~/lib/theme";

afterEach(cleanup);

function assertNoInlineStyle(container: HTMLElement) {
  expect(container.querySelector("[style]")).toBeNull();
}

describe("Strict CSP (style-src 'self' & Trusted Types) rendering guards", () => {
  it("renders Scoplen brand marks, eggs, and lockups without inline style attributes", () => {
    const { container } = render(
      <div>
        <Mark size="2rem" mood="rest" />
        <Mark size="2rem" mood="awake" look={{ x: 0.4, y: -0.2 }} tilt={12} />
        <Mark size="2rem" mood="closed" />
        <Mark size="2rem" mood="low" />
        <Lockup size="lg" />
        <HostEgg seed="host-1" active />
        <HostEgg seed="host-2" attention />
      </div>,
    );
    assertNoInlineStyle(container);
  });

  it("renders AppearanceDialog with all 5 themes and zero inline styles", () => {
    const { container, getByText } = render(
      <AppearanceProvider>
        <LocaleProvider initial="en">
          <AppearanceDialog open onOpenChange={() => {}} />
        </LocaleProvider>
      </AppearanceProvider>,
    );
    expect(getByText("Paper")).toBeTruthy();
    expect(getByText("Brutal")).toBeTruthy();
    expect(getByText("Sakura")).toBeTruthy();
    expect(getByText("Midnight")).toBeTruthy();
    expect(getByText("Phosphor")).toBeTruthy();
    assertNoInlineStyle(container);
  });

  it("renders OperatorView and AccountApp without inline styles", () => {
    const op = new OperatorClient("https://console.example");
    const opRender = render(
      <AppearanceProvider>
        <LocaleProvider initial="en">
          <OperatorView client={op} invalidLink={false} />
        </LocaleProvider>
      </AppearanceProvider>,
    );
    assertNoInlineStyle(opRender.container);

    const accRender = render(
      <AppearanceProvider>
        <LocaleProvider initial="en">
          <AccountApp
            origin="https://console.example"
            shared={sharedBrowser}
            invalidLink={false}
          />
        </LocaleProvider>
      </AppearanceProvider>,
    );
    assertNoInlineStyle(accRender.container);
  });
});

describe("scoplen-server manifest.json v1 compliance", () => {
  it("validates dist/manifest.json and dist/index.html against console.rs bounds", () => {
    const distRoot = resolve(process.cwd(), "dist");
    if (!existsSync(join(distRoot, "manifest.json"))) {
      throw new Error("Run bun run build before verifying dist/manifest.json");
    }
    const manifest = JSON.parse(
      readFileSync(join(distRoot, "manifest.json"), "utf8"),
    ) as {
      version: number;
      assets: { path: string; bytes: number; sha256: string }[];
    };
    expect(manifest.version).toBe(1);
    expect(manifest.assets.length).toBeGreaterThan(0);
    expect(manifest.assets.length).toBeLessThanOrEqual(256);

    let total = 0;
    let wasmCount = 0;
    for (const asset of manifest.assets) {
      expect(asset.path).toMatch(
        /^(index\.html|assets\/[A-Za-z0-9_.-]+\.(js|css|woff2|wasm))$/,
      );
      const data = readFileSync(join(distRoot, asset.path));
      expect(data.length).toBe(asset.bytes);
      const digest = createHash("sha256").update(data).digest("hex");
      expect(digest).toBe(asset.sha256);
      total += asset.bytes;
      if (asset.path.endsWith(".wasm")) {
        wasmCount++;
        expect(asset.bytes).toBeLessThanOrEqual(8 * 1024 * 1024);
      } else {
        expect(asset.bytes).toBeLessThanOrEqual(2 * 1024 * 1024);
      }
      if (asset.path.endsWith(".css")) {
        const css = data.toString("utf8");
        expect(css).not.toMatch(/data:(font|application\/font)/i);
      }
    }
    expect(wasmCount).toBe(1);
    expect(total).toBeLessThanOrEqual(16 * 1024 * 1024);

    const html = readFileSync(join(distRoot, "index.html"), "utf8");
    expect(html).toContain('<meta name="scoplen-hosted-binding" content="1">');
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(html).not.toMatch(/\sstyle\s*=/i);
    expect(html).not.toMatch(/https?:\/\//i);
  });
});
