# Phase 13 — Security, performance and scalability

## Shared and private equipment

Open **Administration → Equipment → Add equipment**. Choose PV module or inverter. Enter a manufacturer, model, source and ratings, then publish. Shared equipment is read from one catalog by every organization, including accounts created later. No copying or enrollment step is necessary. A platform operator manages the shared versions. An organization owner without that grant manages the private library.

- **Edit model** publishes a new revision. Saved designs retain the selected revision and ratings. Revision 1 of P500 and I10 uses the original example IDs, including compatibility for old links.
- **Delete** in Administration removes the model from new selections for all organizations. Select **Show deleted equipment** and **Restore** to make it available again.
- **Delete model** in the workspace library affects only that organization. Workspace writers can hide a shared item, restore a locally hidden item, or publish a separate private model. Only an operator can restore a globally withdrawn item.
- Filter by manufacturer and type together, or search by model. The available manufacturers come from the records. The two supported engineering types are PV modules and inverters. The new-drawing form uses the latest active revision. It links to the library if a required category is empty.

The example values remain synthetic. Publishing a specification does not certify its accuracy. Migration 0012 preserves drawing snapshots. It adds a row-secured organization visibility table and indexes for export processing and expiry.

## Security and operations

- The API keeps the existing account checks, role enforcement, session revocation, workspace transaction scope and database row policies. Signed project downloads require a valid signature, unexpired link, current membership and matching content digest.
- Project attachments use a restricted filename, canonical base64, PDF markers or bounded JPEG/PNG dimensions. Image dimensions are limited to 16,000 pixels per side and 40 million pixels. These format checks do not establish that a file is safe. A dedicated malware scanner and external private object storage remain deployment work. Current artifacts use private PostgreSQL storage.
- Nginx applies a browser content policy and limits request bodies to 4 MiB by default. [Phase 13B](phase-13b.md) documents the equipment upload exception. The API rejects compressed request bodies. Individual project attachments retain their smaller size limit. JSON archive round trips allow up to 4,100,000 bytes. Access logs omit URL parameters, cookies and bodies.
- Use **Administration → System health** for the serving API instance's last 15 minutes, up to 10,000 HTTP responses. Review access denials, rate limits, server errors, p50/p95 latency, heap use and Redis status. The dashboard flags server errors and p95 at or above 1,500 ms. Correlate response request IDs with JSON API logs. External alert delivery, centralized retention and redaction review are deployment responsibilities.
- Compose uses a private Redis service and database 1 for preview state and throttling. The existing queue worker uses its own namespace. Route limits use the request address seen by Express. Set `SOLARCAD_TRUSTED_PROXY` to a verified proxy address or exact subnet when appropriate. Restrict direct API access and overwrite forwarding headers at the ingress. Without trusted proxy configuration, clients behind a proxy share the proxy's rate bucket. Set `SOLARCAD_WEB_ORIGIN` to the external HTTPS origin for secure cookies in deployment.
- A configured Redis outage makes readiness fail. Liveness stays independent. Without `REDIS_URL`, a standalone development API keeps local counters and previews. Do not run multiple standalone instances in that mode. Production needs a private authenticated broker, secret distribution, TLS termination, capacity monitoring and managed backups.
- Preview keys include organization, workspace, actor, drawing and job. Atomic state changes coordinate apply and cancel across instances. Previews expire in ten minutes with 16 active slots per organization and 128 in total. A lost generation process may require a fresh preview. The PostgreSQL save version remains authoritative.
- The export worker prefers organizations least recently served and then the oldest request. Row locks and leases protect concurrent claims. The worker expires artifacts according to the selected retention interval.

## Designer and measurements

The 2D editor accepts up to 5,000 panels per drawing. Existing bounds on 100 strings, 50 inverters and 500 structures still apply. Zooming in restores panel cell detail in dense views. The explorer searches across pages of 200 modules. Spatial queries reduce comparisons for placement, editing, layout planning and projected shadows. Exact geometry tests still decide the result.

Run `npm test`, `npm run build`, `npm run api:generate` and `npm run test:foundation -- --browser`. Use `npm run test:scale` separately with Docker and Playwright Chromium installed. The runner creates a disposable stack with test users, checks simultaneous saves and exports for two organizations, then times synthetic drawings. Each scene has 50 panels per string, with no inverter assignment. The 5,000-panel planner test exercises the capacity limit. It does not measure a full optimization search.

### Local reference run

Windows, Intel Core i7-10700, headless Chromium 159, 1600 × 960 viewport, local Docker services. Three samples per size for save, reload, new-page open, preview, JSON export and JavaScript heap. Pan and drag use frame intervals over three gestures each with movement assertions. Values are p50 / p95 in milliseconds except heap in MiB.

| Panels | Save | API reload | Open | Pan | Drag | Preview | JSON export | Heap |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 19 / 36 | 9 / 17 | 154 / 240 | 16.7 / 16.8 | 16.7 / 16.8 | 168 / 168 | 524 / 638 | 5 / 5 |
| 500 | 33 / 34 | 10 / 11 | 194 / 199 | 16.7 / 16.7 | 16.7 / 16.8 | 156 / 157 | 533 / 653 | 6.3 / 6.3 |
| 1,000 | 43 / 43 | 12 / 13 | 170 / 177 | 16.7 / 16.7 | 16.7 / 16.7 | 149 / 163 | 665 / 669 | 5.7 / 6 |
| 5,000 | 161 / 248 | 36 / 44 | 484 / 514 | 16.7 / 16.7 | 16.7 / 16.7 | 67 / 86 | 652 / 745 | 12 / 12 |

This is a short local 2D sample. For three observations the reported p95 is the maximum. Open uses a fresh page within one browser context, which can reuse cached assets. Frame intervals describe browser animation callbacks. Recheck input latency, electrical overlays, 3D, heavy documents, multiple simultaneous users and production hardware before setting service objectives.

## Recovery verification

Use a private PostgreSQL custom-format backup and keep it outside source control. The local verification used `pg_dump -Fc` with the SolarCAD database. To rehearse migration, pass the dump path to `npm run test:foundation -- <backup-path>` for a compatible local fixture. This harness is designed for development data and seeds test identities. It restores into a disposable stack, replays the ledger twice and compares the drawing and sheet counts and checksums. It never replaces the running database. The local rehearsal preserved 88 drawings and six sheet revisions. Agree retention, recovery targets and a controlled production restore procedure before release.
