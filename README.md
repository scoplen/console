# Scoplen Console

**Manage SSH access for your team from a browser.** Organize hosts and logins,
approve temporary access and check who changed what in the audit log.

[User guide](docs/guide.md) · [Deploy](#deploy-the-console) · [Contributing](CONTRIBUTING.md) · [AGPL-3.0-only](LICENSE)

## Open the Console

For a self-hosted server, start at its HTTPS address. For an invitation,
a hosting request or first-time setup, follow the full link you received.
If your provider manages browser access, open [Teams in the hosting
service](docs/guide.md#connect-a-hosted-team) to manage your team and
review binding requests.

| Path | What you can do |
| --- | --- |
| `/` | Sign in with your Scoplen Account to [manage hosts and logins](docs/guide.md#teams-hosts-and-logins) or [review access requests](docs/guide.md#access-requests). |
| `/join-team` | [Review an invitation](docs/guide.md#team-invitations) and join a team. |
| `/bind-team` | As an Organization Owner, [review a hosting request](docs/guide.md#connect-a-hosted-team) before you approve it. |
| `/setup` | Use the server's setup link to [register the first Operator passkey](docs/guide.md#operator-setup-and-sign-out). |
| `/operator` | Sign in with a passkey to administer the deployment. |

Team members use their Account password. Operators sign in separately.
An Operator session grants no team membership.

## Deploy the Console

To serve this build with [Scoplen Server](https://github.com/scoplen/server),
install the [build prerequisites](CONTRIBUTING.md#prerequisites) and run these
commands from the repository root.

```sh
bun install --frozen-lockfile
bun run prepare:browser
bun run build
```

Copy the entire `dist/` directory, including `manifest.json`, to the server.
Set `console.assets_dir` or the `SPL_CONSOLE_ASSETS_DIR` environment override
to its absolute path. Start or restart the Server API role to validate the
bundle and serve the Console from the same HTTPS origin as the API.

If the bundle is missing or invalid, Console routes return HTTP 503.
Check the configured directory and manifest before restarting.

---

Scoplen is a Plystra project. [Project principles](PROJECT_PRINCIPLES.md) · [Report a security issue privately](mailto:scoplen-security@plystra.com)
