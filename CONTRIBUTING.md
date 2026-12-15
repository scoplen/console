# Contributing to Scoplen Console

Read the [project principles](PROJECT_PRINCIPLES.md). Include a test for the
failure case when changing behavior. Keep secrets, local data, `.env` files and
deployment credentials out of version control.

## Prerequisites

Use Bun 1.3.14, Node.js 24.16.0, `tar` and a native C toolchain. Building the
[shared browser package](https://github.com/scoplen/proto/tree/main/crates/scoplen-browser)
also requires Rust 1.99.0 with the `wasm32-unknown-unknown` target and
`wasm-bindgen-cli` 0.2.129. On Linux, install Clang and LLVM's `llvm-ar`.

## Preview the interface

```sh
bun install --frozen-lockfile
bun run prepare:browser
bun run dev
```

Open [the local preview](http://127.0.0.1:5193/?demo=1) for a sample team.
The preview uses sample events and cannot verify a deployment's signatures.
To test sign-in, [serve the production build](README.md#deploy-the-console)
from the same HTTPS origin as Scoplen Server.

## Check your changes

```sh
node scripts/sync-console-contract.mjs --check
bun run typecheck
bun run build
bun run test
```

The tests read the build manifest. When updating the pinned version of
[Scoplen Proto](https://github.com/scoplen/proto), regenerate the API types
with `node scripts/sync-console-contract.mjs` and run `bun run prepare:browser`
again before these checks.

The Console workflow keeps the tested `dist/` as a commit-specific artifact
for 14 days. Extract it into a fresh directory, retain the licenses, and
keep the previous bundle available for rollback. A workflow artifact is
intended for evaluation and requires independent verification before release.

## License and sign-off

Contributions follow [AGPL-3.0-only](LICENSE). Preserve file-level SPDX notices
and third-party attribution. Use `type(scope): description` for commit subjects.
Sign each commit under the [Developer Certificate of Origin](https://developercertificate.org/)
with `git commit --signoff`. Use `git merge --signoff` for merges.
