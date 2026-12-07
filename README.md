# Scoplen Web Console (`@scoplen/console`)

Scoplen is a Plystra project.

Web management console for `scoplen-server`, built with **React Router (SPA mode)** and **CSP-safe `shadcn/ui` primitives**, aligned visually and structurally with `scoplen/client`.

## Design & Architecture

- **Visual parity with `scoplen/client`**:
  - All 5 Scoplen themes (`paper`, `brutal`, `sakura`, `midnight`, `phosphor`) paired with `light`, `dark`, and `system` color schemes via `app/styles/themes.css` and `app/lib/theme.tsx`.
  - Bilingual UI (`English` / `简体中文`) with local serif typography (`Lora` + subset `Scoplen Serif SC`), `Inter`, and `JetBrains Mono` in `app/fonts/`.
  - Shared Scoplen visual components (`<Mark />`, `<Lockup />`, `<HostEgg />`, `<Pick />`, `<AppearanceDialog />`) under `app/components/scoplen/`.
- **Strict `scoplen-server` CSP & Trusted Types compliance**:
  - `app/entry.client.tsx` mounts cleanly with `createRoot` and `createBrowserRouter` to satisfy `require-trusted-types-for 'script'` and `trusted-types scoplen-browser-worker`.
  - Zero inline `style=""` attributes across primitives, components, and charts (`style-src 'self'`).
  - Vite `assetsInlineLimit: 0` guarantees all `.woff2` font files are emitted as same-origin assets (`font-src 'self'`).
- **Cryptography & Policy Tooling**:
  - Uses `@scoplen/browser` (Rust/WASM staged in `.browser/`) for client-side operator proofs, WebAuthn/passkey and Argon2id worker handshakes, OpenSSH import parsing, and Rust-backed Cedar rule generation.
- **Routes**:
  - `/` & `/join-team`: Team member sign-in (`AccountApp`) and `TeamWorkspace` (Hosts split-pane, Host details inspector, Host groups, Logins, Routes, Snippets, Access rules, Host Grants, Requests, Member groups, Members, Invitations, Audit verification, and Team settings / Plystra Auth OIDC federation).
  - `/operator` & `/setup`: Operator session setup and hardware-backed passkey sign-in (`OperatorView`).

## Development & Commands

```bash
# Install dependencies
bun install

# Build verified @scoplen/browser WASM from the pinned public Proto archive
bun run prepare:browser

# Refresh the checked-in protocol types after changing the Proto pin
node scripts/sync-console-contract.mjs

# Start local HMR dev server on http://127.0.0.1:5193
bun run dev
# Tip: append ?demo=1 in development to preview the full interactive TeamWorkspace locally
```

## Verification & Production Build

```bash
# Verify browser WASM checksum, React Router route types, and TypeScript
bun run typecheck

# Build SPA bundle and generate verified dist/index.html + dist/manifest.json (v1)
bun run build

# Run Vitest, including CSP and compliance checks against the generated manifest
bun run test
```

Tailwind limits utility detection to `app/` for reproducible CSS builds across checkouts.

`bun run build` validates all generated assets against `scoplen-server`'s `console.rs` bounds (`<= 256` assets, single `.wasm <= 8 MiB`, non-WASM assets `<= 2 MiB`, total bundle `<= 16 MiB`, and zero `data:font/` URIs in CSS). Point `scoplen-server` at the build output with:

```text
SPL_CONSOLE_ASSETS_DIR=/path/to/console/dist
```
