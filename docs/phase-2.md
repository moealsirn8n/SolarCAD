# Phase 2 · Database and API foundation

Historical milestone. [Phase 3](phase-3.md) supersedes the unauthenticated sandbox configuration and adds membership checks.

## Scope and boundaries

Phase 2 preserves the existing editor and adds a workspace drawing library. It runs with Node 22.22, NestJS, PostgreSQL 16, Drizzle and Docker Compose. The API deliberately supports only a server-configured local sandbox. No authenticated identity, membership checks, workspace selection, project ownership or production tenancy is available yet. Anyone with access to this local instance shares the same sandbox.

The Phase 1 draft URLs still point at the same UUIDs. Migration 0002 reserves a local organization and workspace exclusively for these records. No customer or owner is inferred. Preserve that separation when adding users. The old database stored no drawing modification times. Existing records initially show the migration time and sort by ID within that timestamp. Future saves record database time.

## Storage and permissions

- The dedicated Compose migration job runs before the API. It uses the initial administrator connection to prepare two roles and transfer ownership of the legacy tables and migration journal. It switches to the non-login migration owner for Drizzle migrations. Only the bootstrap job and PostgreSQL receive the administrator password.
- The API connects as `sc_runtime`. It can read the active organization and workspace, read and insert drawing and snapshot rows, update drawing contents, version and modification time, and append audit and outbox entries. It cannot change the schema or update historical snapshots or audit rows.
- Organization and workspace IDs form composite keys on drawings. Snapshot foreign keys also include the source drawing ID. The Drizzle transaction helper sets transaction-local context, and repositories filter by the same keys. [PostgreSQL row security](https://www.postgresql.org/docs/16/ddl-rowsecurity.html) applies to the runtime role. The database connection is trusted to establish the context. HTTP callers cannot choose it. Database policy tests do not substitute for user authorization.
- Each successful save writes the draft, optional snapshot, audit record and outbox event in one transaction. Events record actor, scope, drawing, version, action and request ID. No outbox dispatcher is running in this phase.
- New migration SQL belongs under `apps/api/drizzle`. Generate from `apps/api/src/drawings/schema.ts`, review foreign keys, data preservation, privileges and row policies, then test both a fresh install and an upgrade. Keep backups outside version control. For rollback restore the backup into a separate database with its matching application version. Verify counts and contents before switching.

## API contract

Nest controllers validate DTOs and normalize errors. The drawing service resolves scope and validates the edited document. The repository issues scoped queries. Nested geometry and electrical validation retain the existing Zod schemas. The frontend uses the generated OpenAPI types with openapi-fetch for workspace metadata and drawing search.

| Endpoint under /api/v1 | Behavior |
| --- | --- |
| GET /workspace | Active organization and workspace names |
| GET /drawings | Newest updates first, ID tie-breaker, case-insensitive name search via search, limit 1–100, default 20. Pass the previous next ID as after. Restart paging when search changes. |
| GET or PUT /drawings/{id} | Existing editor contract. Use version 0 to create and the last saved version for updates. Conflicts return 409. Include revision true for an SLD snapshot. |
| GET /drawings/{id}/sheets | Latest 100 saved SLD revisions |
| GET /drawings/{id}/sheets/{version} | Read-only snapshot |
| GET /health/live | Process check, independent of the database |
| GET /health/ready | Requires the internal readiness token. Compose supplies it directly to the probe. Returns 503 when the database or scope is unavailable. |
| GET /docs and /openapi.json | Swagger UI and machine-readable contract |

Errors include status, message, requestId and a fields array under error. The API echoes a valid X-Request-Id header or creates a UUID. Run `npm run api:generate` to refresh both the document and TypeScript definitions.

## Local acceptance

1. Follow the root README setup steps. The migration job exits successfully and API and web become healthy. Open [Workspace](http://localhost:4180/workspace). Search by part of a drawing name and page between results.
2. Choose **New drawing**, name it, open **Single-line Diagram**, and choose **Save new SLD revision**. Return to **Workspace**, search for the drawing, reopen it and check the saved revision. The example and the original editor links remain available.
3. Run `npm run test:foundation` for a fresh disposable Compose database. The harness applies migrations twice, creates fixtures for two organizations and three workspaces, and checks rollback, isolation, permissions, cross-workspace references, request IDs, DTO errors, search, pagination, conflict behavior, audit and outbox writes. It stops only the disposable database and checks liveness and readiness.
4. For an upgrade rehearsal run `node scripts/phase2-test.mjs .local/pre-phase2.dump --browser` with a trusted SolarCAD pre-upgrade custom-format dump in place of the example path. It checks content digests before and after migration and runs Playwright against that temporary copy. Install Chromium first. The harness removes its randomly named test environment on exit.
5. Run `npm test`, `npm run build` and `npm run test:smoke` for domain tests, compilation and queue/API restart coverage.

## Next phase

Implement authenticated accounts, organization memberships, server-authorized workspace selection, role checks and identity-scoped audit attribution. Re-test isolation through user sessions before opening access beyond the local developer environment.
