# Phase 3 · Accounts and workspace access

## Local setup

Run `npm ci`, `npm run setup` and `docker compose up -d --build --wait`. Setup appends missing identity database and signing secrets to the ignored .env file. Retain those secrets across restarts and backups. Losing the signing secret also prevents decryption of enrolled authenticator seeds.

Open [SolarCAD](http://localhost:4180/workspace), choose **Create account**, fill in an email, a name, an organization and a password of at least 12 characters. Select Individual or Company. Open [Mailpit](http://localhost:4182/), follow the link in the verification message and choose **Verify email**. Sign in to see the drawing library. All messages stay local. Mailpit shows every local test message and must stay on loopback. Use synthetic accounts.

If you already have local drawings, they are preserved in the separate local sandbox. No new account receives them automatically. After verifying the intended account, the database operator can explicitly assign the first sandbox owner once from the SolarCAD directory. This grants control of **all** historical sandbox drawings and snapshots. Use the actual verified email in place of the example.

```sh
node scripts/sandbox-owner.mjs owner@example.test
```

Refresh the workspace and switch to **Local sandbox / Local drafts**. Existing drawing links work in that workspace. To change ownership subsequently, invite a member to the sandbox and use the transfer flow.

## What to test

1. **Team** lets a user create a separate organization. Owners can create workspaces, rename the organization, set the accent color, create roles and transfer ownership. A workspace selector shows only authorized scopes. Owners automatically have access to every workspace in their organization.
2. Create a second test account in a separate browser profile. In the owner's first workspace invite its verified email with the Viewer role. Open the invitation in the second profile, sign in as needed and accept. The invitation is single use, bound to the email and workspace, and expires after seven days.
3. Viewers can open drawings and SLD revisions. Server permission checks prevent saves. Designers can save. Managers can also invite and administer non-manager memberships within their permitted scope. Custom roles configure drawing edits and member management separately. A role change revokes that member's existing workspace keys. Removal revokes affected device sessions.
4. **Account** lists sessions and supports revocation. Enroll an authenticator using the displayed setup key, confirm the code and save the single-use recovery code offline. Using that recovery code at sign-in disables the lost authenticator and revokes other sessions and keys. Enroll again immediately. A password reset link lasts 30 minutes. Reset revokes sessions and keys and retains enrolled MFA.
5. Create a 90-day workspace API key with read or edit access under **Account**. The value is displayed once. Use the Bearer scheme with the drawing API. Keys cannot administer accounts or memberships. Their write access is bounded by the member's current workspace role.
6. Transfer ownership to a member of the active workspace after confirming the owner's password. Ownership changes under a row lock with an audit record. The prior owner becomes a viewer in the active workspace and loses implicit owner access elsewhere.

## Implementation

Migration 0003 adds accounts, single-use tickets, organization profiles, workspace roles, members, invitations, sessions, API keys and identity events. The identity connection has no drawing grants. The drawing runtime cannot query identity tables directly. Drawing reads and writes require the existing transaction-local organization and workspace context plus a PostgreSQL membership policy. The API resolves current permissions from the database on every protected request. The editor pins requests to its opened workspace so a switch in another tab cannot silently redirect a save.

Passwords use Argon2id. Short-lived access JWTs and rotating refresh credentials are carried in HTTP-only cookies. Sessions expire after 30 days, access tokens after ten minutes. The database stores digests of refresh credentials, invitation links, recovery codes and API keys. TOTP seeds use authenticated encryption. See [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [PostgreSQL row security](https://www.postgresql.org/docs/16/ddl-rowsecurity.html).

Run `npm run test:foundation -- --browser` for disposable database, API, Mailpit and browser checks. Running browser tests directly against the normal stack creates synthetic accounts and drawings. Prefer the disposable harness. If running locally with cached SolarCAD container images and limited space, compile the workspace using `npm run build` and use `docker compose -f compose.yaml -f compose.prebuilt.yaml up -d --no-build --wait`. This fallback mounts local dependencies and compiled files read-only, and requires compatible native modules and existing images.

## Limits

This is a development installation. Production email delivery, HTTPS and external secret management, distributed rate limiting, incident monitoring and independent security review are pending. Roles currently govern drawing read/write and team administration. Project-level access, shared catalogs and customer billing are later work. The overview page contains public synthetic examples only.