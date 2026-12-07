# Contributing

Read the [project principles](PROJECT_PRINCIPLES.md) and the Scoplen
[repository and contract guidance](https://github.com/plystra/scoplen-docs/blob/main/02-workspace-and-repositories.md)
before making changes. Specify shared contracts in Scoplen Docs before updating the
consumer. Follow the Console's locked tools and [verification commands](README.md#verification--production-build).
Include failure-path tests when changing behavior.

The repository uses [AGPL-3.0-only](LICENSE) and the same [contribution rules as Scoplen Server](https://github.com/scoplen/server/blob/main/CONTRIBUTING.md).
Preserve existing file-level license notices and third-party attribution. Use
`type(scope): description` for commit subjects and add a
[Developer Certificate of Origin](https://developercertificate.org/) sign-off
with `git commit --signoff`. Use `git merge --signoff` for merges. Keep secrets,
local data, `.env` files and deployment credentials outside version control.

The DCO workflow uses the signed Console import snapshot `b6de338` as its
initial default-branch boundary. New branches check every commit absent from
the fetched default branch. Later pushes and pull requests check their full
event range. The original author may certify a missing historical sign-off in
a later signed commit using a `DCO-Remediation-For: <full commit SHA>` trailer,
with the same author and sign-off identity as the original contribution.
Run `bash scripts/test-dco.sh` to verify these cases locally.
