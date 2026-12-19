# SolarCAD | Delivery and local acceptance

**Current project direction.** Build SolarCAD independently. SolarWise supplies the visual and workflow reference only. Earlier extraction, import and migration proposals below are historical and superseded.

**Approved update.** [Phase 15K](phase-15k.md) covers only 15K.1, 15K.2, 15K.3, 15K.6, 15K.7 and 15K.8. The checklist defines the approved scope and the review for each area.

**Current focus.** Start with the Visual Designer and CAD tools. [Phase 15](#phase-15--private-beta-preparation) covers 15A, 15B, 15C, 15D, 15F, 15I and 15J. The interface remains open to revision throughout private testing. The immediate target is a free, invitation-only pilot. The original Phase 1–14 milestones below remain as project history.

**Current status.** [Phase 13](phase-13.md), [13B](phase-13b.md), [13C–13E](phase-13cde.md) and [13F–13G](phase-13fg.md) have local implementations. The two original example models use the shared equipment catalog. Visual and engineering acceptance, staging measurements, security review and production acceptance remain open. [Phase 14](phase-14.md) has passed local integration and recovery exercises. The hosted release workflow and owner sign-off are pending.

**Historical status through Phase 4.** Phase 1 is implemented. Phase 2 has a working database and API foundation. Phase 3 adds authenticated, membership-scoped local access. [Phase 4](phase-4.md) connects workspace projects and sites to the designer and versioned equipment. The editor includes independent experiments from later phases. The numbered editor steps are separate from the platform phases. Neither SaaS acceptance nor SolarWise designer parity has been met.

| Area | Running today | Required before acceptance |
| --- | --- | --- |
| Storage | Scoped transactions, PostgreSQL row policies, version checks, audit, outbox and SLD snapshots | Project ownership and explicit administrator assignment of legacy sandbox data |
| Identity | Sign-in, sessions, memberships, roles and enforced drawing permissions | Production delivery and independent security review |
| Projects | Workspace projects, sites, plans, coordinates, catalog revisions and linked drawings | Licensed imagery, production file handling and verified equipment |
| Editor | Sample roof, CAD tools, structures, wiring, sizing, editable SLD | Project-hosted designer, matching command placement, navigation, panels, canvas controls and side-by-side interaction review |

**Original Phase 4 acceptance milestone.** Review the Phase 4 workflow before expanding the editor. A user signs in, selects an organization and workspace, creates a project and site, opens the designer and saves a drawing. The drawing and its SLD history must reopen from that project. A user outside the workspace must have no access using the same URLs. Preserve unowned local data separately until explicitly assigned. Keep the synthetic roof as an optional example. Compare the independent designer against the reference at the same viewport in all four modes before accepting Phase 5.

**First usable milestone.** Complete Phases 1–5 as one vertical slice. An engineer signs in, creates a project and location, selects real equipment specifications, opens the independently built SolarCAD designer, places and wires modules, saves, reloads and prints a sheet. The first enhancement then builds on that editor’s geometry, selection and undo behavior. [Verified source baseline](solarwise-audit.md) · [Architecture and schema](architecture.md)

For reproducible checks, Phase 1 should provide one documented local Compose command, a disposable test profile and a seed command. The seed should include organizations A and B, two workspaces in A, an owner, designer and viewer, metric equipment fixtures, and versioned example drawings. Use synthetic data throughout. Each phase ends with its test results, exact UI path, command or API example, and any remaining limitations in its release notes.

## Phase 0 — Audit and extraction strategy

**Dependency and status.** SolarWise commit `179bed5`. Audit complete and approved for the Phase 1 foundation. The audit records the source inventory, extraction/removal matrix, database and application proposal, renderer evaluation, benchmarks and phase tests.

**Local acceptance**

1. Read the [audit](solarwise-audit.md), follow the project host to `VisualDesigner`, and trace a visual save through `prepareDesign` to migration 006. The named source files and tables should agree.
2. Review the isolated build, unit, browser and API results. Compare the current planner’s append behavior and 5,000-panel round trip with the older release guides. Use the audited commit as the baseline.
3. Review the decisions at the end of this document. Accept or amend the baseline, migration boundary and first enhancement. Approval authorizes the next phase.

**Pending.** Manual parity review by an engineer and production-style load measurements.

## Phase 1 — Repository and architecture

**Dependency and status.** Approved and implemented in `solar-cad`. The web, API and optional worker have independent Docker targets. PostgreSQL runs in the local stack. The startup page shows live NestJS API status and two read-only sheets from a synthetic design. Both sample sheets use original SolarCAD code. [Setup and test commands](../README.md)

**Local acceptance**

1. From a fresh SolarCAD checkout, follow the new README to install pinned dependencies and start the local Compose stack using a separate environment file.
2. Open the web URL and request `GET /api/v1/health/live`. Expect a SolarCAD page and successful API response. Stop the API and check that the UI reports the connection failure.
3. Run the workspace build and CI smoke commands. Inspect runtime imports, Compose volumes and connection defaults. All runtime dependencies and mutable storage should belong to SolarCAD.

**Local results · 15 December 2026.** Clean npm install and workspace builds passed. The fixture test verifies deterministic layout and string assignments. Two Chromium tests passed for sheet navigation, API status and mobile layout. The disposable Compose test processed a real Redis/BullMQ job, stopped the API, continued to serve the sheets, and verified the API again after restart. The local CI workflow is defined in the repository. Its hosted run is pending.

**Pending.** Phase 2 upgraded the drawing and SLD migrations with scoped storage. Authenticated workflows and persistent engineering records follow. The independent editor implementation remains in Phase 5.

## Phase 2 — NestJS, PostgreSQL and Drizzle foundation

**Dependency and status.** Phase 1. Implemented for local acceptance. Typed PostgreSQL schemas, Drizzle migrations, separate roles, scoped transactions, a migration job and disposable fixtures cover the local editor. The NestJS API provides drawing and snapshot storage, workspace metadata, paginated drawing search, Swagger, DTO validation, error fields, correlation IDs and protected readiness. The workspace uses a client typed from OpenAPI. Audit and outbox records commit with saves. [Phase 2 operations and tests](phase-2.md)

**Local acceptance**

1. Migrate a fresh disposable database using the documented migration command. Run it again and inspect the ledger. Expect exactly one application per migration.
2. Exercise a valid request, invalid DTO and missing-scope repository test. Check the status, field error, request ID, rollback and least-privilege DB role. Stop the disposable DB and verify readiness reports failure while liveness remains available.
3. Generate the OpenAPI document and client, run the Nest integration suite and rehearse a populated forward migration. Expect the previous records and foreign keys to survive.

**Pending.** Workspace membership and user-facing project persistence. PostGIS adoption depends on a measured location/roof query.

## Phase 3 — Authentication, organizations and tenant isolation

**Dependency and status.** Phase 2. Implemented for local testing. See [account and workspace acceptance](phase-3.md). Scope includes registration, verification, reset, Argon2id password storage, JWT access/rotating refresh tokens, device sessions, MFA and scoped API keys. Memberships, invitations, configurable roles, owner transfer, workspace scope and branding use separate runtime, identity and migration privileges. The UI includes sign-in, registration, workspace switching, account and team screens.

**Local acceptance**

1. Create A and B through registration, verify email using the local mail catcher, invite an engineer to only workspace A1, accept once and switch workspaces as the owner. Expect visible projects/actions to follow the active membership.
2. Through the integration fixtures, access A1, A2 and B with each role and key. Confirm the viewer can read permitted records, the engineer is denied A2 and B, and DB writes involving foreign tenant IDs fail even under pool reuse.
3. Enable MFA, exercise login and recovery, rotate a refresh token and revoke the device. Reuse the old token and verify denial. Transfer ownership under concurrent requests and confirm exactly one active owner with an audit trail.

**Pending.** Customer billing and platform-wide operations. Later modules must extend isolation tests to their own records.

## Phase 4 — Projects, locations and equipment

**Dependency and status.** Phase 3. [Local implementation and limitations](phase-4.md). Add design-focused project and location records, multiple locations, optional coordinates, site plan assets and private/global versioned equipment. Implement catalog, project, location and upload APIs. Expose Projects → Locations and Equipment Library with module/inverter forms, tracker ports, datasheets, search, revisions and comparison. Use an imagery adapter with explicit provider attribution.

**Local acceptance**

1. Create a project, add two locations and reload each direct URL. Add an address-only site and a coordinate at latitude zero. Expect distinct records and no guessed coordinates.
2. Upload a known plan and a module datasheet. Check that an authorized signed download matches its checksum and another organization cannot fetch it. Test an invalid upload and storage failure.
3. Select a global module and create a private inverter with two trackers. Publish a new catalog revision, reload, compare specs and verify that B can see only the global entry. Exercise map attribution and the manual plan flow with imagery unavailable.

**Pending.** Satellite coverage, price, export rights and region selection require a provider decision. Technical cable, transformer, optimizer and protection fields arrive with the engineering model.

## Phase 4B — Project management interface

The [local management workflow](phase-4b.md) adds the dashboard, directory, project workspace, client records, team assignments and project history. Review the visual and workflow differences before accepting parity. Phase 5 remains the independent designer milestone.

## Phase 5 — Build the independent SolarCAD designer

**Local test release.** Open the [designer walkthrough](phase-5.md) to try the project workflow, panel selection and string review. Full parity is pending hands-on review.

Implement the familiar explorer, central canvas, properties inspector, mode switching and editing workflows in original SolarCAD components. Use SolarCAD fixtures, identifiers, database and APIs.

**Acceptance.** Place, select, move, rotate and undo panel edits. Assign strings to inverter inputs, switch between layout, electrical, SLD and validation modes, then save and reopen. Review the experience against the desired SolarWise layout and behavior before enhancing it in Phase 6.

## Phase 6 — Advanced CAD workspace and site model

**Dependency and status.** Phase 5. [Local test release](phase-6.md). Editable roof faces, north alignment, obstacles with heights, parapets, walkways, mounting areas, named layers and groups, measurements and local recovery are available. Geometry and edit summaries are validated in versioned drawing saves. Independent command replay and full 3D plane transforms remain pending.

**Local acceptance**

1. In Layout, calibrate a 10 m by 8 m horizontal rectangle. Measure its edge and area. Expect 10 m and 80 m² within the published geometry tolerance. Add a sloped face and verify the inspector distinguishes plan area from surface area.
2. Group a row, snap to an edge, add an anchored dimension, toggle a layer, then move its anchor and undo. Expect the dimension, IDs and selection to remain consistent. Delete its anchor and verify the broken dimension is identified.
3. Add a walkway, move a module across its setback and inspect the exact affected panel and rule. Restore a local draft after browser restart, then test recovery against a changed remote version and after workspace switching.

**Pending.** Geometry-based clearance checks use the configured setbacks. Region-specific rule packs require review and versioning.

## Phase 7 — Automatic layout and optimization

**Dependency and status.** Phase 6. [Local test release](phase-7.md). Compare bounded layouts on named surfaces. Prioritize panel count or DC capacity, then apply additions to a versioned drawing. Energy production scoring depends on Phase 9.

**Local acceptance**

1. Reuse the baseline 10 m by 8 m rectangle with 1 m by 2 m, 500 W modules, 0.5 m setbacks, 0.1 m inter-panel and row gaps, portrait and zero rotation. The baseline grid produces 24 modules and 12 kWp. Check physical clearances independently of the displayed total.
2. Add an obstacle, a second roof and a locked wired row. Preview two configurations. Confirm reported usable area excludes overlaps only once, all new panels fit, locked IDs/wiring survive, and the engineer can adjust a placement and undo.
3. Apply the chosen proposal twice using one operation key, and apply an older proposal after a roof edit. Expect one insertion and a stale-input conflict. A cancelled job must leave the drawing untouched.

**Pending.** State search limits and objective in every result. Ground-mounted terrain fidelity depends on available elevation data. A heuristic count is a candidate solution.

## Phase 7B — Professional CAD interface

The [workspace guide](phase-7b.md) covers the local release, including ribbon commands, screen layers, live tracking, side panels and string confirmation. Drawing storage and project permissions are unchanged.

## Phase 8 — Electrical design and engineering engine

**Dependency and status.** Phase 5 topology and Phase 7 layout. [Local engineering screening](phase-8.md) is implemented in the designer and NestJS. It covers versioned inputs, tracker and combiner topology, cable proposals, installation factors, overrides, equipment schedules, a bill of materials and regenerated SLDs. The project view reads the saved report. Independent verification, jurisdiction acceptance and detailed protection, battery and optimizer models remain open.

**Local acceptance**

1. Load the audited thermal fixture with 20 modules, the documented coefficients and module temperatures of 5°C and 65°C. Expect cold Voc 1,038.8 V, cold Vmp 885.6 V and hot Vmp 688.8 V. Lower a tracker limit and confirm the finding points to that tracker. Remove a coefficient and expect an unknown result. [Source test vector](../../solarwise/tests/rc12-approval.test.mjs)
2. Wire separate and combined combiner outputs, allocate parallel strings and try an occupied port. Verify port uniqueness, module order, summed input currents and SLD topology survive save/reload. Recheck after changing the inverter revision.
3. Enter documented conductor, route length, temperature and installation method. Compare size/drop and protection results with an independently reviewed reference case including its units and tolerance. Remove an input, request approval and inspect the reason for a blocked decision.

**Pending.** Each new method and supported jurisdiction needs its own reference cases and engineer review. Datasheet coverage and AC/battery model support must be visible in the UI and reports.

## Phase 9 — 3D, shading and simulation

**Dependency and status.** [Local implementation and verification](phase-9.md) build on Phases 6–8. SolarCAD now renders the site in 3D, samples direct-beam shading, stores versioned whole-array production studies and compares proposed layouts with the same monthly profile. Weather can be edited or imported as CSV. The bundled profile is synthetic. Terrain, measured-weather integration and field validation remain open.

**Local acceptance**

1. Open a known pitched roof in Layout and 3D, select the same panels and compare IDs, roof normals, elevations and transformed corners. Change tilt once and confirm both views update.
2. Model a vertical obstruction and a horizontal surface under a reference sun position. Compare projected shadow direction and length to the analytic test. Record date, timezone and chosen sun-position method.
3. Run the documented unshaded weather fixture, compare monthly and annual AC to the pinned reference model within a predeclared tolerance, then compare two obstruction scenarios with the same weather. Change an input and verify older results retain their original assumptions. Retry a failed run and confirm one published result.

**Pending.** Describe model uncertainty and dataset coverage. Advanced electrical shading, terrain and bifacial models require separate validation. Financial feasibility remains optional future scope.

## Phase 10 — Revisions and collaboration

**Dependency and status.** [Local implementation and verification](phase-10.md) build on Phase 5 drawing history and Phase 8 engineering findings. Each save records a snapshot. Design changes, reviews and published presentations have distinct lifecycles. A time-limited edit lock coordinates one writer at a time. The independent SolarCAD interface uses the existing designer and project navigation. Production publication and owner review of workflow parity are pending.

**Local acceptance**

1. Duplicate a design into alternatives A and B. Move one row in B and change a catalog revision. Compare by object and specification, restore an older version as a new draft and verify earlier approved snapshots and exports.
2. Sign in as two users, acquire a lease, let it expire and have the second editor acquire it. Reject the old writer’s save, offer recovery, and verify both participants see the accepted revision.
3. Have a reviewer comment and approve, share a published snapshot, then edit the draft. Open the link in a fresh session, check its revision, revoke it and verify subsequent access is denied.

**Pending.** Simultaneous multi-writer command merging is a later extension if the coordinated workflow proves insufficient.

## Phase 11 — Reports and engineering exports

**Dependency and status.** [Implemented and checked locally](phase-11.md) on top of Phases 8–10. Reports, proposals, drawing sheets, SLDs and schedules use saved revisions. The background exporter produces PDF, PNG, SVG, DXF, XLSX, versioned JSON and approved ZIP handovers. Each job records its source manifest, progress, expiry and artifact hash. The materials schedule distinguishes calculated quantities, recorded equipment and missing information. Owner review of workflow parity and production validation remain open.

**Local acceptance**

1. From Exports choose a known approved revision. Generate a layout, SLD and schedule. Inspect page scale, units, dimensions, branding, string order, revision and module count. Open DXF in an independent reader and measure a known edge. Open XLSX and verify totals.
2. Round-trip a design containing two roofs, both combiner modes, attachments and annotations through JSON export, dry-run import and apply. Compare entity associations and checksums. Missing files or unavailable equipment must appear in the preview.
3. Stop and restart a worker during a large export. Expect one completed artifact, consistent progress, correct source revision and authorized download. Test imagery attribution/export restrictions and an expired link.

**Pending.** DWG depends on a technically suitable licensed converter and successful compatibility tests. Quote design quantities from recorded components and validated mounting rules.

## Phase 12 — Subscriptions and platform administration

**Dependency and status.** [Implemented locally with a sandbox provider](phase-12.md). Organization subscriptions use versioned offers, trials, monthly and annual terms, feature grants, usage limits, invoices and an event ledger. A separately built operator interface supports accounts, organizations, plans, shared equipment, capabilities, usage, export operations, system health, audit history, identity events and announcements. Live provider integration, production pricing and review of the user experience remain open.

**Local acceptance**

1. In Admin, edit a test plan’s price, features and seat/project/storage/API quotas. In the customer Billing screen start a trial, upgrade and downgrade using a sandbox provider. Check effective dates, invoices and access using the configured plan version.
2. Replay a signed provider event, deliver related events out of order and submit concurrent creates against the last available project slot. Expect one accounting entry per event and enforcement of the quota.
3. Check the same design calculation before and after a plan change for the same authorized inputs. Visit the separate admin app as a customer, then as a platform operator. Confirm scoped access, audit entries, queue inspection and announcement visibility.

**Pending.** Live payments, tax settings, plan prices, trial length and commercial policies require owner configuration.

## Phase 13 — Security, performance and scalability

**Dependency and status.** [Implemented and exercised locally](phase-13.md) with production validation outstanding. Original acceptance scope follows. Exercise tenant boundaries across API, database, caches, workers, imports and downloads. Benchmark spatial indexes, incremental commands, batched validation, browser culling and background exports. Implement rate limits, quotas, structured telemetry, alerting and retention. Profile the current SVG layer before authorizing a renderer change.

**Local acceptance**

1. Run the A1/A2/B access matrix through normal reads/writes, pooled connections, expired sessions, job retries, signed asset access and tenant switches. Assert expected denials and no cross-scope rows or cache responses.
2. On a recorded reference device, collect repeatable p50/p95 for cold open, pan/drag, planner preview, save/reload, heap and export using 100, 500, 1,000 and 5,000 panels. Include a dense wired scene. Suggested initial budgets for review are ≤33 ms p95 pan frame time and ≤2 s p95 save for 5,000 panels on a local API. Freeze the device, dataset and concurrency before treating these as release gates.
3. Run concurrent autosaves on separate designs and simultaneous exports from two tenants. Verify conflict handling, queue fairness, memory bounds and responsive editor input. Compare with a Canvas/WebGL prototype only when a measured bottleneck warrants it.

**Pending.** Hardware, peak tenant mix, retention, recovery objectives and production service budgets require agreement and staging measurement.

## Phase 13B — Equipment and workspace experience

[Local equipment and workspace guide](phase-13b.md). Shared and private catalogs support product cards, PDF previews and revision history across all equipment categories. Drawing setup and the designer surface the corresponding references. Further visual parity review remains open.

## Phase 13C — Platform experience

The dashboard and project directory share design priorities, filters, table and card preferences and CSV export. The shared shell, drawing browser, account and operator views have updated navigation and controls.

## Phase 13D — Equipment library and engineering

Primary equipment changes, revision-linked schedules, equipment and usage exports, additional MPPT inputs and historical usage are available locally. See the [workflow guide and calculation scope](phase-13cde.md).

## Phase 13E — Designer and CAD

The designer supports directional selection, wired and unassigned selections, customizable panel numbering and individual series cable grips with undo. Review these interactions against representative projects before release.

## Phase 13F — Advanced electrical engineering and simulation

[Power flow and wired simulation](phase-13fg.md) cover tracker margins, AC feeder screening, independent inverter clipping, DC and AC loss estimates, hourly demand, grid exchange and scheduled battery dispatch. SC-Y1 remains available.

## Phase 13G — Reports, commercial features and billing readiness

[Report center and estimates](phase-13fg.md) add printable reports, Excel tables, scoped revision history and project estimates. Subscription changes show quota impacts. Operator reconciliation is local and payment collection remains disabled.

## Phase 14 — Integration, testing and release

**Dependency and status.** Phases 1–13 and acceptance evidence. Locally implemented and tested. The [release guide](phase-14.md) records the Compose environments, CI workflow, backup, restore, application rollback, seed fixtures, API contract, browser coverage and operator checks. Hosted CI, production configuration and owner review remain open.

**Local acceptance**

1. Use a fresh checkout and the documented local setup. Register an organization, create a location, open the SolarCAD editor, wire, review, approve, simulate and export. Repeat through documented API calls and compare the results.
2. Restore a database backup and object versions into an empty environment. Reopen a project, validate revision links, equipment snapshots, asset checksums and tenant permissions. Record observed recovery time and recovery point.
3. Rehearse upgrading a populated staging copy with a queued export and active draft. Revert application/worker versions using the compatibility procedure. Verify recovery, jobs and history, then run Vitest, Jest and Playwright from CI on the release candidate.

**Release gate.** Owner reviews workflow parity, supported calculation methods and limitations, open severity-ranked defects, isolation evidence, performance results and operational recovery evidence before production deployment.

## Phase 15 — Private beta preparation

The release sequence keeps existing projects, drawing history, equipment revisions, permissions and CAD behavior intact. Use SolarCAD's own components. The numbered checkpoints below supersede the earlier 15B numbering. The [source and build guide](phase-15a.md) describes the first release check.

| Phase | Scope | Priority | Evidence for review |
| --- | --- | --- | --- |
| 15A | Source protection, version control and reproducible builds | Critical | Recover a committed baseline from Git, check excluded files and verify matching clean build outputs and hosted release tests on the same revision. |
| 15B.1 | Designer ribbon cleanup and contextual controls | Critical | Each tab presents tools for the current job. Check selection changes, keyboard access, narrow displays, recovery and less common commands. |
| 15B.2 | Entire SaaS interface and design consistency | Critical | Compare navigation, forms, filters, feedback and saved preferences across the workspace and admin views. |
| 15B.3 | Dashboard and advanced project management | High | Duplicate a project with selectable content. Compare independent alternatives within one project and select a preferred design. Tasks and discussions stay excluded. |
| 15B.4 | Professional CAD editing and precision tools | High | Select rows and modules, edit precise dimensions, snap, drag and undo without losing references. |
| 15B.5 | Advanced cable routing and electrical interaction | High | Pick adjacent DC leads, adjust parallel spacing in 2D and 3D, confirm strings and verify MPPT connections. |
| 15B.6 | Mounting structures and realistic 3D | High | Check group movement, front and back tilt, supports, cable attachment and roof geometry across views. |
| 15B.7 | Equipment library and engineering integration | High | Compare compatible models, preview a replacement, recheck affected calculations and retain existing revision snapshots. |
| 15B.8 | Simulation and design comparison | High | Compare yield, shade and losses for the chosen revisions. Identify outdated or missing results separately from zero. |
| 15B.9 | Reports, proposals and customer presentation | High | Verify the chosen revision, assumptions, ratings and units across the report, proposal, presentation and downloadable files. |
| 15B.10 | Collaboration and approval workflows | Medium | Exercise edit locking, review, approval, resubmission and revision history for permitted users. |
| 15B.11 | Administration and platform management | Medium | Check role changes, organization settings, shared equipment, plan limits and audit events across accounts. |
| 15B.12 | Performance, accessibility and usability testing | High | Record large drawing performance, keyboard and focus behavior, legibility and task completion on desktop and narrow screens. |
| 15C | Independent engineering verification | Critical | Record reviewed examples, tolerances, results and limitations for calculations, simulation, diagrams, schedules and reports. Mark preliminary outputs. |
| 15D | Security and tenant isolation review | Critical | Review owner, engineer, viewer, operator and unrelated account access to records, uploads and shared links. Log fixes and retests. |
| 15F | Email and account recovery | Critical | Verify controlled delivery, expiry, single use and recovery from failed verification, invitation and password reset messages. |
| 15I | Onboarding, product pages and support | High | A tester can understand the free pilot, pricing and terms, find the privacy notice, create a first project and get help. |
| 15J | Private beta testing and refinement | Critical | Record workflow feedback, issue severity, steps, owners, fixes and retest outcomes before a decision on wider testing. |

See the [15C reference calculations](phase-15c.md), [15D permission checks](phase-15d.md) and [15F mail recovery guide](phase-15f.md) for the local verification scope. Professional review, external security assessment and delivery through a production email provider remain outstanding.

Each phase needs evidence for its own scope. Existing features provide the baseline for review. Record unfinished items and carry them forward through pilot testing.

The [15I and 15J pilot guide](phase-15i-j.md) covers getting started, enrollment controls, feedback and owner decisions. Automated test results are separate from pilot feedback. Human testing and a decision on wider access remain open.

### Interface review during 15B and 15J

The [15B.1–15B.3 guide](phase-15b-workspace.md) covers the ribbon, shared workspace and project changes. The [15B.4–15B.6 guide](phase-15b-designer.md) covers precision positioning, parallel cable routing and adjustable 3D supports. The [15B.7–15B.9 guide](phase-15b-engineering.md) covers equipment screening, revision comparisons and customer proposals. The [15B.10–15B.12 guide](phase-15b-review.md) covers design reviews, administration and usability checks. Pilot feedback is still needed.

The first [15B designer update](phase-15b.md) implements compact CAD controls, row-specific tilt, string review, inverter input management and direct cable editing. User testing and the remaining SaaS interfaces are still open.

Start with a restorable baseline from 15A. Work on the interface while engineering, security and onboarding checks proceed. Preview substantial changes on representative screens before applying them across the product.

1. **Visual Designer and CAD tools first.** Retain the ribbon, explorer, canvas, inspector and command shortcuts. Compare placing modules by rows and columns with dragging an area. Check orientation and terminal changes, brush selection, smooth drag and release, explicit string confirmation, MPPT connection, cable editing and undo.
2. Follow the drawing back to its project, location and equipment. Verify that users can return to the same project and revision.
3. Compare desktop and narrow layouts in the workspace. Check navigation, search, filtering, forms, empty states, errors and keyboard focus.
4. Review the saved design, simulation, SLD and downloaded report together. Confirm that identifiers, units, ratings and revision labels agree.
5. Feed private beta observations back into 15B. Repeat the relevant checks after each change.

### Three launch stages

| Stage | Audience and activity | Decision before proceeding |
| --- | --- | --- |
| 1. Private beta | Selected engineers and companies test for free in a controlled environment. Begin with synthetic projects. | Review usability, engineering limitations, access boundaries, recovery and unresolved defects before inviting external testers or accepting customer data. |
| 2. Public beta | Open registration to a wider audience and measure onboarding, reliability and support needs. | Obtain a separate launch decision after hosting, monitoring and recovery arrangements have been tested. Keep paid checkout disabled until billing is verified. |
| 3. Commercial launch | Enable paid subscriptions and publish the commercial offer. | Verify live billing, refunds, support and operational readiness. Record owner approval before release. |

**Deferred work.** Production hosting (15E), live payments (15G), production monitoring and scheduled recovery (15H), and production deployment (16) remain outside the current scope. Existing sandbox billing and local recovery tests stay available. No stage opens registration, invites customers, sends messages or collects payments automatically.

## Decisions for this review

1. **Editor baseline.** Recreate the familiar four modes using SolarCAD code and fixtures in the first usable release.
2. **Data boundary.** Build a fresh SolarCAD database with Drizzle. Support explicit import of authorized design data with a dry run and provenance. Work from synthetic fixtures during migration.
3. **First enhancement.** Prioritize calibrated roof faces, associative measurements and clearance feedback on manual edits, followed by layout proposals that protect locked or wired panels.
4. **Renderer decision.** Preserve SVG through parity, benchmark dense drawings, then add a GPU layer only where measurements justify it. Use one geometric model for subsequent 2D and 3D views.
