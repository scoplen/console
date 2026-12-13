# Scoplen Web Console (`@scoplen/console`)

Scoplen is a Plystra project. This repository uses [AGPL-3.0-only](LICENSE)
and follows the Server's Developer Certificate of Origin contribution rules.
[Contributing](CONTRIBUTING.md)

The independent source repository for Scoplen's native Web Console. It builds a React
Router SPA with the Scoplen visual identity for teams and deployment operators.
Maturity is Exploration and maintenance is Active.
[Repository boundary](https://github.com/plystra/scoplen-docs/blob/main/02-workspace-and-repositories.md) · [Project principles](PROJECT_PRINCIPLES.md)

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
  - The generated API types and private browser package share one exact published `scoplen/proto` pin in `scripts/sync-console-contract.mjs`. K-8 records the versioned `@scoplen/terminal` delivery for future terminal and playback integration.
- **Routes**:
  - `/` and `/join-team` open native Account password sign-in and the team workspace. Team operations use the Server's current Membership and Cedar checks. A Team invitation resolves in this Account session.
  - `/bind-team` opens a registered hosting service's Organization binding request. A current native Owner signs in, selects their Organization, and reviews the service origin, tenant and allocation before approval.
  - `/operator` and `/setup` open the deployment Operator passkey path. Setup registers the first credential. A fresh passkey sign-in opens the separate Operator session.

The production application calls the public Scoplen API at the same deployment HTTPS
origin. The airily.io resource view manages hosted provisioning, lifecycle and usage
in `airilyio/console`. Native Account and Operator authority comes from Scoplen.
Hosted Team binding uses the D-181 hosting service and tenant fields. Serve the bundle
from a Server with hosted Team binding enabled. Check the Organization, deployment,
hosting service, tenant, allocation and deadline before approving. Return to the
hosting service to complete the binding before signing out. Keep this tab open and
choose **Check confirmation** to see whether the service received the approval.
This reads the same request without submitting another approval. Check the final
binding status in the hosting service. If the Console reloads, reopen the request
from the hosting service.

### Account sign-in and local lock

On the team and hosted binding pages, **Cancel and clear this tab** stops
the password check. Enter your password again to start a new attempt.
**Lock this tab** (or **Lock** on the binding page) removes local access
immediately, including while sign out is pending. A local lock does not
confirm revocation on the server. After an uncertain sign out, retry in
this tab while the original access credential is valid. Once it expires,
lock the tab to clear local access. If the server limits attempts, wait
until **Sign in** or **Retry sign out** is available. Neither action runs
automatically.

### Operator setup and sign out

Open the server's setup link in a supported HTTPS browser. The Console
removes the setup fragment before routing. Create the passkey and then
sign in with it. A reload requires signing in again. If registration was
interrupted, try signing in before returning to setup.

**Sign out** asks the server to revoke only this Operator session.
The Console reports success once the server confirms revocation.
If the result is uncertain, keep this tab open and choose **Retry sign out**
when the wait ends. Retries use the original access credentials with a new
proof and never run automatically. **Lock this tab** removes local access
immediately, even while sign out is pending. It does not confirm server
revocation. Use it if the retry window expires.

### Linked devices and SSH certificate governance

In **Team settings**, select **Check current link** for your own linked membership.
Select **Show enrolled devices**, choose one device, and start sign-in within five
minutes of signing in with your Scoplen password. Check the selected device ID and
deadline in the original tab. Complete sign-in with the provider in the new tab,
then select **Check sign-in result** in the original tab before the deadline. The
server keeps the proof for that device only. Repeat for each additional device.
Abandon a pending attempt here or wait for it to expire if its original response
was lost. Returning to this tab checks the local deadline without sending a
request. If the request expired, sign in again with your Scoplen password before
starting a new one.

**Check current link** hides the Device result while the request runs. The original
result returns only for the same signed-in member, link, provider connection and
selected device within its original validity period. A failed check, a changed
binding or refreshing the device list clears the result. Checking the link cannot
extend a proof or grant SSH access.


The in-tree Server Console currently has the D-174 Device sign-in proof and D-175
certificate-governance controls. Their adoption in this frontend remains part of the
migration.
[Acceptance and migration status](https://github.com/plystra/scoplen-docs/blob/main/17-implementation-roadmap.md#gate-v11-web-console)

## Development & Commands

```bash
# Install locked dependencies
bun install --frozen-lockfile

# Build verified @scoplen/browser WASM from the pinned public Proto archive
bun run prepare:browser

# Refresh the checked-in protocol types after changing the Proto pin
node scripts/sync-console-contract.mjs

# Start the local dev server for UI work
bun run dev
```

The shared WASM build requires Node 24, Rust 1.99.0 with the
`wasm32-unknown-unknown` target, wasm-bindgen-cli 0.2.129, and a native C
toolchain. Linux also needs Clang and LLVM's `llvm-ar`. The dev-only
`http://127.0.0.1:5193/?demo=1` uses the fixture team transport. For native
authentication testing, serve the production build on the Scoplen HTTPS origin.
[Shared browser tools](https://github.com/scoplen/proto/blob/main/crates/scoplen-browser/README.md)

## Verification & Production Build

```bash
# Verify the generated types against the exact Proto pin
node scripts/sync-console-contract.mjs --check

# Verify browser WASM checksum, React Router route types, and TypeScript
bun run typecheck

# Build SPA bundle and generate verified dist/index.html + dist/manifest.json (v1)
bun run build

# Run Vitest, including CSP and compliance checks against the generated manifest
bun run test
```

Tailwind limits utility detection to `app/` for reproducible CSS builds across checkouts.

`bun run build` emits a static entry, assets, licenses and v1 `manifest.json` in
`dist/`. The build checks the Server loader's limits of 256 assets, one WASM
module up to 8 MiB, other assets up to 2 MiB each, and a 16 MiB total. Fonts
are same-origin files. Before starting the Server API role, set
`console.assets_dir` to the absolute build directory or apply the environment
override.

```text
SPL_CONSOLE_ASSETS_DIR=/path/to/console/dist
```

Server validates the manifest on startup and serves only the supported entries and
listed assets. An invalid or missing bundle returns a clear 503 on the Console
routes. Health, readiness and public API checks retain their own behavior. Server CI,
Docker and the offline Personal image currently build their default assets from
`server/web/console`. The independent build uses the same serving contract.
[Server runtime configuration](https://github.com/plystra/scoplen-docs/blob/main/12-server-architecture.md#7-web-console)
