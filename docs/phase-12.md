# Subscriptions and platform administration

## Where to start

Open [Company settings → Billing](http://localhost:4180/billing) for the active organization. All workspaces in that organization share one plan. Members can compare versions, usage and effective feature access. Only the owner can change a subscription or see the organization's invoices and billing history.

Open [Platform administration](http://localhost:4180/admin/) to manage the installation. A separate Vite entry loads the admin frontend from `apps/admin/src`. The server checks the authenticated session and the operator registry. API keys and workspace roles cannot grant operator access. The admin dashboard shows customer metadata, usage and export status. It does not provide an operator download of customer drawings or export contents.

## Installation and operator access

Use Node 22.22 or newer and the Compose setup in the [README](../README.md). Run `npm run setup` on existing installations before restarting to add the platform database password and sandbox webhook secret to the local environment. Run `docker compose up -d --build --wait` to apply the migration and start the new services. Existing organizations start on the configurable default plan, with no invoice. Existing design records, memberships and approvals remain in place.

An authorized local host administrator can grant or revoke operator access for an existing verified account using the following commands. Replace the example address with the intended account. A grant or revocation produces an audit entry. Reload the portal after changing access.

```sh
npm run platform:operator -- grant operator@example.test
npm run platform:operator -- revoke operator@example.test
```

## Plans and billing

- **Plans** starts with Free, Professional, Team and Enterprise. Prices, trial lengths, grants and quotas are editable seed data. The free baseline stays available for new organizations and expiring trials. It retains all existing tools on installation. Publishing a revision preserves each existing subscriber's pinned terms. Archive a paid offer to stop new signups and restore it to make it available again.
- **Subscriptions** lets an operator apply a published version immediately, including moving an organization to the latest version of the same plan. The owner can switch in Billing. A trial can be used once per organization. It returns to the default plan on expiry. There is no automatic paid conversion.
- A paid subscription starts an immediate sandbox period at the selected monthly or annual price. There is no proration. A lower monthly list price, a return to the baseline, or changing the same plan from annual to monthly takes effect at the current paid period end. Use **Undo change** before then. Ending a trial returns to the baseline immediately. The local reconciler processes due periods every 15 seconds and on subscription reads. An unresolved failed payment falls back to the baseline at period end.
- **Invoices** shows simulated receipts in AED. Open **View invoice → Print / Save PDF**. Amounts are stored as integer minor units. The server chooses the pinned price and period. No bank or card data is collected. **History** records subscription and invoice changes.

## Limits and feature flags

Active projects and designs count across the organization. Archiving releases a slot and restoring or importing requires capacity. Seats count distinct accepted users including the owner. Multiple workspace memberships for the same person count once. Storage covers decoded uploads and available export bytes, in units of 1,048,576 bytes. The API meter counts authorized API key calls in the UTC calendar month. Browser session traffic is outside that meter.

PostgreSQL checks quota-increasing writes under the organization subscription lock. Lower limits never remove existing work. A downgrade can block new allocations until usage is reduced. A full storage allowance fails an export before publication. Release storage or upgrade and retry the job. The server checks plan grants and platform flags on new production studies, report jobs, client publications, private equipment revisions and workspace API keys. Existing API keys also require effective API access on each request. Disabling a feature preserves prior records.

## Operator workflow

| Screen | Actions |
| --- | --- |
| Overview, Usage, System health | Review organization counts, resource use, monthly API history, database connectivity, export worker connection, pending jobs and due renewals. Refresh for a new snapshot. |
| Users and Organizations | Search the account and organization directories. Suspend or restore workspace access. Suspending a user revokes their device sessions. Operator accounts are protected from suspension through this screen. Billing continues during an organization suspension. |
| Plans, Subscriptions, Invoices, Payment events | Publish terms, change a subscription, inspect test invoices and review event processing outcomes. |
| Equipment | Add a global module or inverter, publish another revision, retire or restore a model. Verify specifications before publishing. Existing pins continue to resolve. |
| Feature flags and Announcements | Pause a capability across the platform. Draft, publish, edit or delete a notice. Customer workspace pages fetch published announcements when opened. |
| Export jobs | Check progress, errors and attempts. Cancel pending work, retry eligible jobs or delete finished artifacts without removing the drawing. |
| Audit log and Security events | Inspect timestamped operator and subscription changes and identity activity. |

## Server and data model

The `0011_platform.sql` Drizzle migration adds the offer catalog, subscription state, operator registry, invoices, events, metering, notices, capabilities, global equipment and quota triggers. A dedicated `sc_platform` connection in `apps/api/src/platform` handles platform transactions. Customer billing derives the organization from the current session. Engineering calculations use the original drawing and ratings. They do not depend on plan prices or quotas.

The API uses `GET /api/v1/subscriptions`, `GET /api/v1/subscriptions/notices` and `POST /api/v1/subscriptions/change`. Changes include the current revision for stale-write detection. The operator app uses `GET /api/v1/platform` and `POST /api/v1/platform/manage`. See [OpenAPI](http://localhost:4180/api/v1/docs) for request schemas.

The local provider accepts `POST /api/v1/billing/webhook` with a JSON event containing `id`, `org`, `generation`, `sequence`, `type` and `total`. It supports `invoice.paid` and `invoice.payment_failed` for an existing service period. The `x-solarcad-signature` header uses `t=<Unix seconds>,v1=<hex HMAC-SHA256>`. Sign the timestamp, a dot and the exact body bytes using the sandbox secret. The allowed clock difference is five minutes. Event IDs are unique. A newer sequence for the current generation and matching price is required to update collection status. Stale or mismatched events are logged without changing the subscription. Repeated confirmation of a paid period does not add another invoice.

## Local acceptance

1. Run `npm test` and `npm run build`. Run `npm run test:foundation -- --browser` with Docker and Playwright installed for isolated integration and browser coverage. The tests create disposable accounts and operator grants. Avoid running browser tests on customer data.
2. Sign in as a regular owner and open Admin. Expect an access restriction. Grant a separate verified test account operator access with the host command. Sign in as that operator and open **Plans**. Add a plan with a one-project limit, a trial, a storage limit and one API call. Update terms and check that a new version appears.
3. In the customer's Billing page start the trial, convert to annual, review the invoice and schedule a downgrade. Verify its date, then undo it. Change the published price and verify that the existing invoice and subscriber terms retain their original price.
4. In **Announcements** publish a message. Reload the customer dashboard and verify that the message appears. Remove the notice and reload. Publish a test equipment revision and verify it in **Equipment** on the customer side.
5. The integration cases in `tests/integration/platform.mjs` exercise concurrent project creates, design slots, accepted seats, storage, API calls, feature flags, job operations, account suspension, event replay, effective dates and equal engineering results. One of the two competing project creates must return 409. Duplicate or stale payment events must leave a single invoice for the service period.

## Scope and pending work

The sandbox has its own signed event format. Live Stripe checkout, payment collection, refunds, tax treatment and reconciliation against a real provider remain outside this local release. The platform uses the existing identity service with explicit operator grants. Health is a point-in-time connection check. The portal shows recent audit and event windows, up to 250 activity records and 200 invoices, jobs or payment events. Production retention, large-tenant performance and deployment hardening remain for later phases.
