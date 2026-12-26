# Scoplen Console guide

[Scoplen Console](../README.md) · [Teams and Hosts](#teams-hosts-and-logins) · [Access requests](#access-requests) · [Team audit](#team-audit) · [EvenRel](#connect-evenrel)

Open your Scoplen deployment in a browser. Use your Account to manage team
access. If you operate the deployment, use the separate Operator sign-in
at `/operator`.

## Connect a hosted team

On a managed deployment, open the team's management panel in your hosting
service. Check the deployment address and use your Scoplen Account. Choose
**Create** if the deployment permits it, or **Join** to paste an
invitation link. Use the panel for team administration. The deployment
may disable standalone Console links.

Start from the binding request in your hosting service. Your Scoplen Server
must support hosted team binding. Sign in as a current Organization Owner
and select the Organization you want to connect. Check the deployment,
hosting service origin, tenant, allocation and deadline before approving.

Keep the approval panel or tab open and complete the binding in your
hosting service before signing out. Choose **Check confirmation** in Scoplen
to see whether the service received your approval. This checks the same
request without submitting another approval. Check the final binding status
in the hosting service. If you reload the Console, reopen the request from
the hosting service.

## Account sign-in and local lock

On the team and hosted binding pages, **Cancel and clear this tab** stops
the password check. Enter your password again to start a new attempt.
**Lock this tab** (or **Lock** on the binding page) removes local access
immediately, including while sign out is pending. A local lock does not
confirm revocation on the server. After an uncertain sign out, retry in
this tab while the original access credential is valid. Once it expires,
lock the tab to clear local access. If the server limits attempts, wait
until **Sign in** or **Retry sign out** is available. Neither action runs
automatically.

## Operator setup and sign out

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

## Teams, Hosts and Logins

Use **Current team** to switch between memberships. On narrow screens,
**Menu** shows team actions and navigation. Press Escape to close it and
return focus to **Menu**. On wider screens the team selector stays in place
while you scroll through the navigation.

Owners and administrators can open **Team settings** to review **Optional
team setup**. Go to **Invite teammates** to review invitations, or **Set up
EvenRel sign-in** to reach the connection settings. Only an owner can
activate the connection. Coordinate host agent installation with the host
administrator. Direct SSH needs no agent.

Hide an individual step or the whole checklist. Use **Show all steps** or
**Show checklist** to restore it. These choices stay in this tab for the
current team membership and sign-in. They do not change team configuration.

To rename the selected team, open **Team settings**. Use 1 to 128 UTF-8
bytes with no leading or trailing whitespace. After a conflict or an
unconfirmed save, choose **Refresh view** and check the current name before
editing again. A matching name cannot prove an earlier save succeeded.

Only an Owner can choose **Dissolve team**. Review the team name in the
confirmation. If the result is unclear, keep this tab and sign-in open.
**Confirm original operation** sends the original request and version
within its 24-hour window. Discarding confirmation clears the selection.
Refresh the team list to see your current memberships. Dissolution revokes
all unexpired certificates issued by the team CA and ends access to its
key revocation list (KRL). Remove trust in that CA on every Host separately.

Select a Host in **Hosts** and choose **Add Login**. Check the preselected
Host, enter the exact remote username and choose **Direct** for a connection
without a jump host or proxy. Save the Login, then edit the Host and select
it as the **Default Login**. Visibility and connection permissions are
separate settings under **Access rules**.

The editor reopens the current resource before you change it. If its version
has changed, or the result of an edit or deletion is unknown, choose
**Refresh view** and inspect the current record. For an uncertain creation,
keep the same tab and sign-in. **Confirm original operation** checks the
original request within 24 hours. If you discard it, review the current
inventory before creating a replacement.

## Team invitations

In **Invitations**, choose **Invite by username** for an existing account.
After the server confirms a pending invitation, share the link and its
password separately. The recipient signs in to the same deployment and
chooses **Join** to review the team and roles. Editing the link clears the
previous review and password field.

If creation or acceptance is uncertain, keep this tab open and choose
**Confirm original operation**. This sends the exact original request.
A later refusal cannot establish whether the first request succeeded.
Dismissal, locking or reloading loses the in-memory password. Review the
current invitations and explicitly revoke the selected pending invitation
before replacing it. An uncertain revocation requires **Refresh view**.

## Team members

Open **Members** and choose **Edit** to read the latest roles and status.
Only a current Owner can change an Owner or grant that role. At least one
active Owner must remain. Suspension, removal and leaving the team withdraw
the member's Grants and add their unexpired team certificates to the KRL.
Reactivation or rejoining leaves those Grants withdrawn and certificates
revoked. Removed members need a new invitation.

Choose **Remove**, check the username and team, then choose **Remove member**.
If the member has changed or the reply is missing, choose **Refresh view**
and review the directory before making another change. The Console never
repeats the edit or removal automatically.

To leave a team without opening the directory, choose **Team settings** and
then **Leave team**. An unconfirmed change to your own membership clears
the selection. Choose **Refresh** near **Current team** to check which teams
you can access now.

## Team audit

Select a team and open **Audit** with an account that has permission to read
its audit events. **Search audit** applies the filters. **Refresh results**
and **Load earlier events** keep the last applied filters. Expand an event to
see its recorded actor IDs, resource and hashes. Missing attribution remains
unknown.

**Verify range** checks all events between the two sequence numbers, including
events hidden by filters. Choose a contiguous interval of up to 4,096 events.
The result distinguishes hash-chain integrity from coverage by a signed
checkpoint. A failed request provides no integrity result.

## Import Hosts

In **Hosts**, choose **Import Hosts**. Use a UTF-8 file up to 1 MiB with up
to 100 records or literal OpenSSH candidates. Review the preview before
submitting. Each imported row creates a new Direct Host and a default Login.
Existing names and endpoints can appear again. The import opens no SSH
connections.

For CSV, use the exact header `name,address,port,username,login_name`. A blank
port uses 22. Leave `login_name` blank to omit the Login name. For OpenSSH,
choose a self-contained configuration with explicit Host names and Users.
Review the diagnostics and select the Ready entries to import. No entries
start selected. Local identity, proxy, command and trust settings stay out of
the import.

If the result is unknown, keep the tab open and choose **Confirm original
import** within 24 hours. This reuses the reviewed rows and operation key.
After discarding a confirmation, refresh and inspect inventory before
preparing another import.

## Access requests

Open **Requests** to cancel your own pending request or review an item under
**Approvals**. Review the requester, Host, exact username, duration, reason and
deadline before approving or denying it. The inbox refreshes every 60 seconds,
including when empty. An unchanged request stays open. If the request changes
or leaves the inbox, review its current details before taking further action.

An approval records a time-limited Grant. Current policies still govern new
connections. **Confirm original action** uses the original decision, key and
version within 24 hours. Keep the same login and tab open until the result is
known. Refreshing the inbox alone cannot confirm an earlier action.

Under **Access rules**, choose **Create simple rule** and **Request temporary
access** to let a member or local group request access to 1–64 Hosts. Review
the generated Cedar policy before saving. Changes to the subject, permission
or selected Hosts require a fresh preview. This rule grants no visibility,
connection or approval permission.

## Host Grants

Open **Host Grants** in a team to inspect connection permissions. Choose
**Create Grant** or **View / edit**, then select an active member and Host.
The remote username preserves spaces and letter case. Enter UTC times to the
second, or select **No expiry**. Check the interval and identity under
**Review Grant** before saving. A Grant does not change Host visibility.
**Withdraw** opens a review. **Withdraw Grant** stops new certificates from
using that Grant. Replacement applies the new terms to future requests.
Neither action adds issued certificates to the KRL.

For a membership revocation, use an authorized enrolled Device to save a
fresh team KRL in the desktop client's SSH setup. The browser cannot download
it. A Host that trusts the CA may still accept a certificate for new SSH or
SFTP connections until it expires or the Host applies a KRL listing that
certificate through `RevokedKeys`. Neither expiry nor a KRL update closes an
established direct connection. Review managed sessions at the Gateway.

For a lost creation response, keep the same tab and login open and use
**Confirm original creation** within 24 hours. A confirmation can describe a
Grant that has since changed or been withdrawn. Use **Refresh Grants** to
review current state after a stale or uncertain replacement or withdrawal.
Leaving the panel discards its draft and any original confirmation data.

## Team Snippets

Open **Snippets** in a team to review shared templates and edit their variable
definitions. A Secret variable has no default. Switching to Secret removes the
previous default. Execution and runtime values stay in the desktop app.

Use Tab to reach the template in the detail view and the arrow keys to scroll
long lines. In the editor, adding a variable, choice or tag moves focus to its
new field. Open the Type selector with an arrow key and press Enter to select.
Escape cancels an open selector or dismisses a confirmation dialog.

If a create response is lost, **Confirm original creation** checks that exact
operation in the same login session within 24 hours. Refreshing the list cannot
confirm what happened. For a stale or uncertain edit or deletion, choose
**Refresh and review** before deciding whether another change is needed.

## Connect EvenRel

In **Team settings**, open **Connect EvenRel** and save the exact HTTPS issuer
URL, including its tenant path and any trailing slash. Use **Application
registration details** to register a private, confidential application for
human sign-in in the intended EvenRel Space. The deployment operator must
trust that issuer before testing.

Under **Test sign-in**, enter the client ID and secret. Choose **Start
sign-in test**, follow the sign-in link in a new tab, then return to the
original team tab and choose **Check test result**. A verified test leaves
team access unchanged. If the start response was lost, wait up to five
minutes for the attempt to expire before starting another.

To install the connection, an Owner who signed in with their Scoplen password
within the last five minutes chooses **Read connection status** under
**Organization connection**. Enter the client ID, secret and exact
case-sensitive `spc_` identifier. Choose **Start candidate verification**,
complete the new sign-in and return to **Check verification**. Review the
issuer, client ID and Space before choosing **Activate connection** or
**Replace connection**. Use **Abandon candidate** to stop before installation.

## Linked devices and SSH certificate governance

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

An Owner can open **Connect EvenRel → SSH certificate governance** and select
**Read governance status**. Review the active connection and use a dedicated
application API key restricted to its EvenRel Space. Replacing or suspending the
connection keeps the requirement in force until an Owner reviews the new connection
and key or explicitly removes the requirement. A governed certificate cannot be
issued or recovered during an EvenRel outage. Denial, connection suspension
or unlinking alone leaves native membership, issued certificates and the KRL
unchanged. Use **Members** to suspend or remove a team member. After a lost
response, read the status again before making another change.
