# Scoplen Console principles

Scoplen is a Plystra project. Console is a Scoplen component and follows the
project's Plystra Craft adoption record. [Scoplen project principles](https://github.com/plystra/scoplen-docs/blob/main/PROJECT_PRINCIPLES.md)

## Scope

- Maturity is Exploration and maintenance is Active.
- This repository owns the independent native Account and deployment Operator
  frontend. Server owns the public API, authorization and verified asset delivery.
  The current default packaged frontend is built from `server/web/console`.
- The production frontend loads from the deployment's HTTPS origin. Password and
  Operator passkey workflows use separate native sessions. Team actions are
  authorized through the current native Membership and Cedar checks. Hosting
  allocation and usage management belong to Plystra Cloud.

## Verification

Use `bun run typecheck`, `bun run build` and `bun run test` with the verified
browser package. Verify the generated API types by running
`node scripts/sync-console-contract.mjs --check`. Validate delivered workflows
through the Server API role with CSP and Trusted Types enforced. Use the
project's visual identity, keyboard and responsive review criteria for visible
changes. [Development and verification](README.md#verification--production-build)

## Licensing and contributions

The repository uses [AGPL-3.0-only](LICENSE) and follows the Server's
Developer Certificate of Origin contribution rules. Preserve file-level SPDX
notices and the third-party license bundle. [Contributing](CONTRIBUTING.md)

V11 tracks the standalone release evidence, supported workflow parity and
migration of the Server container, CI and offline asset input.

Review this record before changing the delivery path or public identity
surfaces. [Console acceptance](https://github.com/plystra/scoplen-docs/blob/main/17-implementation-roadmap.md#gate-v11-web-console)
