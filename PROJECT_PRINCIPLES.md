# Scoplen Console principles

Scoplen is a Plystra project. The Console is actively maintained at the
Exploration stage.

## Keep permissions separate

Scoplen Server authorizes team actions using current membership and Cedar
policies. Signing in as a deployment Operator with a passkey does not give
the Operator a team member's permissions. A hosting service needs an Owner's
approval to finish linking an Organization. The service manages its own
allocation and usage.

## Protect the browser session

Serve the Console, API, fonts and browser tools from the same HTTPS origin.
Keep Content Security Policy and Trusted Types enforced. Make it clear when
a tab has locked locally and when the server has confirmed session revocation.

## Make sensitive actions reviewable

Show the affected team, host and identity before asking for confirmation.
If the result is uncertain, let the user check the original request. Never
repeat a sensitive action automatically. Keep these flows accessible by
keyboard and on narrow screens in both English and Simplified Chinese.

[Contributing](CONTRIBUTING.md) · [AGPL-3.0-only](LICENSE)
