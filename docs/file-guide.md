# File guide

Use the [structure review](structure.md) for the design decisions. This guide covers the source layout and configuration, including generated API contracts. Each link opens the file in its owning directory. A former path in the last column is relative to the repository root.

| Start here | Main areas |
| --- | --- |
| [Web and admin](#web-and-admin) | Browser startup, shared access, customer screens and operator console |
| [Visual designer](#visual-designer) | CAD, layout, electrical design, studies, review and exports |
| [API](#api) | Application startup, requests, persistence and domain calculations |
| [Data changes](#data-changes) | Migration SQL and Drizzle metadata |
| [Workers and packages](#workers-and-packages) | Document rendering, background jobs and shared code |
| [Operations](#operations) | Root configuration, infrastructure and scripts |
| [Tests](#tests) | Unit, integration, smoke and browser scenarios |
| [Documentation](#documentation) | Implementation guides, roadmap and history |

## Web and admin

`apps/` contains the services and interfaces that ship with SolarCAD. `apps/web/` builds both browser entries. `apps/admin/` owns the operator UI. Browser applications share session handling. Only the server decides what the signed-in account may do.

### `apps/web/`

Browser package and build configuration.

| File | Purpose |
| --- | --- |
| [`index.html`](../apps/web/index.html) | Customer page host and browser bootstrap. |
| [`package.json`](../apps/web/package.json) | React, Three.js, PDF preview and Vite dependencies and web commands. |
| [`tsconfig.json`](../apps/web/tsconfig.json) | Browser compiler options and inclusion of the admin source. |
| [`vite.config.ts`](../apps/web/vite.config.ts) | Multi-page build inputs, development server and API proxy. |

### `apps/web/admin/`

HTML host for the separate operator bundle.

| File | Purpose |
| --- | --- |
| [`index.html`](../apps/web/admin/index.html) | Loads the admin React entry for the /admin/ route. |

### `apps/web/public/`

Static browser assets served at the site root.

| File | Purpose |
| --- | --- |
| [`mark.svg`](../apps/web/public/mark.svg) | SolarCAD mark and favicon. |

### `apps/web/src/`

Browser composition and cross-feature entry points.

| File | Purpose |
| --- | --- |
| [`main.tsx`](../apps/web/src/main.tsx) | Selects workspace, presentation, status and designer views from the URL. |
| [`Shell.tsx`](../apps/web/src/Shell.tsx) | Navigation, account controls, workspace selection and top bar. |
| [`shell.css`](../apps/web/src/shell.css) | Workspace navigation, breakpoints and shell overrides. |
| [`platform.css`](../apps/web/src/platform.css) | Shared styles for workspace, portfolio, account and operator screens. |
| [`style.css`](../apps/web/src/style.css) | Global typography, base controls and overview styling. |
| [`session.ts`](../apps/web/src/session.ts) | Active membership, scoped requests, session refresh and sign-out. |
| [`names.ts`](../apps/web/src/names.ts) | Cleans display labels and derives readable site names from stored text. |
| [`api.generated.ts`](../apps/web/src/api.generated.ts) | Generated request and response types from the API OpenAPI document. |
| [`AccountGate.tsx`](../apps/web/src/AccountGate.tsx) | Stable admin import for the account gate. |
| [`Billing.tsx`](../apps/web/src/Billing.tsx) | Stable admin import for the billing UI, shared types and display helpers. |

### `apps/web/src/account/`

Authentication, organization settings and subscription screens.

| File | Purpose | Former path |
| --- | --- | --- |
| [`AccountGate.tsx`](../apps/web/src/account/AccountGate.tsx) | Sign-in, registration, verification, invitations and password recovery. | `apps/web/src/AccountGate.tsx` |
| [`accounts.css`](../apps/web/src/account/accounts.css) | Authentication and account settings layout. | `apps/web/src/accounts.css` |
| [`Team.tsx`](../apps/web/src/account/Team.tsx) | Membership, invitations, workspace administration and account security settings. | `apps/web/src/Team.tsx` |
| [`Billing.tsx`](../apps/web/src/account/Billing.tsx) | Plan selection, usage, invoice printing, notices and shared plan display controls. | `apps/web/src/Billing.tsx` |
| [`billing.css`](../apps/web/src/account/billing.css) | Billing cards, usage meters, dialogs, notices and print styling. | `apps/web/src/billing.css` |

### `apps/web/src/projects/`

Project management and equipment selection.

| File | Purpose | Former path |
| --- | --- | --- |
| [`Projects.tsx`](../apps/web/src/projects/Projects.tsx) | Project and site directory, dashboard, clients, project lifecycle and equipment views. | `apps/web/src/Projects.tsx` |
| [`projects.css`](../apps/web/src/projects/projects.css) | Project forms, lists, cards, map and detail layouts. | `apps/web/src/projects.css` |
| [`EquipmentFilters.tsx`](../apps/web/src/projects/EquipmentFilters.tsx) | Shared catalog filtering, manufacturer grouping and latest-revision selection. | — |
| [`EquipmentCard.tsx`](../apps/web/src/projects/EquipmentCard.tsx) | Product photo cards and saved card or list preference for each catalog. | — |
| [`EquipmentFields.tsx`](../apps/web/src/projects/EquipmentFields.tsx) | Common identity, reference and specification inputs for all equipment categories. | — |
| [`EquipmentMedia.tsx`](../apps/web/src/projects/EquipmentMedia.tsx) | Image processing, drag and drop, revision file previews and downloads. | — |
| [`EquipmentUsage.tsx`](../apps/web/src/projects/EquipmentUsage.tsx) | Drawing links and pinned revisions for the selected equipment model. | — |
| [`Portfolio.tsx`](../apps/web/src/projects/Portfolio.tsx) | Dashboard and project browsing with design priorities, capacity filters and loaded row export. | — |
| [`downloadCsv.ts`](../apps/web/src/projects/downloadCsv.ts) | UTF-8 CSV downloads with escaped fields and spreadsheet formula protection. | — |
| [`media.css`](../apps/web/src/projects/media.css) | Responsive catalog cards, file controls, shared model dialog and file preview layout. | — |
| [`equipment.css`](../apps/web/src/projects/equipment.css) | Responsive filters and manufacturer groups in the customer and operator catalogs. | — |
| [`ElectricalSummary.tsx`](../apps/web/src/projects/ElectricalSummary.tsx) | Shows engineering information and links to drawing workflows from a project. | `apps/web/src/ElectricalSummary.tsx` |
| [`SiteFields.tsx`](../apps/web/src/projects/SiteFields.tsx) | Location inputs, coordinate handling and map controls. | `apps/web/src/SiteFields.tsx` |

### `apps/web/src/reports/`

| File | Purpose |
| --- | --- |
| [`Reports.tsx`](../apps/web/src/reports/Reports.tsx) | Report type, filters, branding and printable previews. |
| [`Estimates.tsx`](../apps/web/src/reports/Estimates.tsx) | Estimate editor, energy assumptions, lifecycle and revisions. |
| [`sections.ts`](../apps/web/src/reports/sections.ts) | Maps engineering, portfolio, study and quote data to report tables. |
| [`export.ts`](../apps/web/src/reports/export.ts) | Builds Excel files with literal text cells and standalone HTML. |
| [`reports.css`](../apps/web/src/reports/reports.css) | Responsive report workspace and print styles. |

### `apps/web/src/workspace/`

Saved drawing directory and service status.

| File | Purpose | Former path |
| --- | --- | --- |
| [`Workspace.tsx`](../apps/web/src/workspace/Workspace.tsx) | Searches and reopens stored drawings and drawing history. | `apps/web/src/Workspace.tsx` |
| [`workspace.css`](../apps/web/src/workspace/workspace.css) | Drawing directory presentation. | `apps/web/src/workspace.css` |
| [`StatusPanel.tsx`](../apps/web/src/workspace/StatusPanel.tsx) | Displays the API connectivity check on the overview. | `apps/web/src/StatusPanel.tsx` |

### `apps/admin/src/`

Operator-only browser interface.

| File | Purpose |
| --- | --- |
| [`main.tsx`](../apps/admin/src/main.tsx) | Routes admin tabs and displays organizations, accounts, usage, jobs, audit and health data. |
| [`Editors.tsx`](../apps/admin/src/Editors.tsx) | Forms for versioned plans, subscriptions, shared equipment and announcements. |
| [`admin.css`](../apps/admin/src/admin.css) | Operator tables, metric cards, form layout and responsive navigation. |

## Visual designer

Each workflow owns its controls and styles. The editor entry composes them and keeps the stylesheet order stable. Read the drawing model first when changing a shared selection or tool.

### `apps/web/src/editor/`

Editor composition, drawing types and stable import paths.

| File | Purpose |
| --- | --- |
| [`Designer.tsx`](../apps/web/src/editor/Designer.tsx) | Coordinates tool state, selection, undo, saving, modes and the workspace layout. |
| [`model.ts`](../apps/web/src/editor/model.ts) | Drawing entities, sample layout, dimensions, placement, mutation and ID helpers. |
| [`diagram.ts`](../apps/web/src/editor/diagram.ts) | Existing entry for the API's shared single-line diagram generator. |
| [`sizing.ts`](../apps/web/src/editor/sizing.ts) | Existing entry for shared string sizing calculations. |
| [`wiring.ts`](../apps/web/src/editor/wiring.ts) | Preserves the wiring import used by calculation tests. |
| [`revisionDiff.ts`](../apps/web/src/editor/revisionDiff.ts) | Preserves the change comparison import used by revision tests. |

### `apps/web/src/editor/workspace/`

CAD application controls around the drawing.

| File | Purpose | Former path |
| --- | --- | --- |
| [`DesignBar.tsx`](../apps/web/src/editor/workspace/DesignBar.tsx) | Saved design selection, design management, commands and panel resizing. | `apps/web/src/editor/DesignBar.tsx` |
| [`Glyph.tsx`](../apps/web/src/editor/workspace/Glyph.tsx) | Reusable CAD tool symbols. | `apps/web/src/editor/Glyph.tsx` |
| [`Ribbon.tsx`](../apps/web/src/editor/workspace/Ribbon.tsx) | Ribbon tabs and command layout. | `apps/web/src/editor/Ribbon.tsx` |
| [`RibbonTools.tsx`](../apps/web/src/editor/workspace/RibbonTools.tsx) | Ribbon buttons, colors and tool groups. | `apps/web/src/editor/RibbonTools.tsx` |
| [`WorkspaceParts.tsx`](../apps/web/src/editor/workspace/WorkspaceParts.tsx) | Command input, context menu, layers and property inspector. | `apps/web/src/editor/WorkspaceParts.tsx` |
| [`StudioToolbar.tsx`](../apps/web/src/editor/workspace/StudioToolbar.tsx) | Compact CAD actions, shortcuts and full ribbon switch. | — |
| [`StudioInspector.tsx`](../apps/web/src/editor/workspace/StudioInspector.tsx) | Selection, string review, inverter and cable controls. | — |
| [`StudioIcon.tsx`](../apps/web/src/editor/workspace/StudioIcon.tsx) | SolarCAD tool symbols and workspace logo. | — |
| [`compact.css`](../apps/web/src/editor/workspace/compact.css) | Compact designer layout, interactive elements and breakpoints. | — |
| [`studio.css`](../apps/web/src/editor/workspace/studio.css) | Designer frame and studio presentation. | `apps/web/src/editor/studio.css` |
| [`workspace.css`](../apps/web/src/editor/workspace/workspace.css) | Ribbon, docked controls, command line and workspace layout. | `apps/web/src/editor/workspace.css` |

### `apps/web/src/editor/cad/`

Plan interaction and geometry editing.

| File | Purpose | Former path |
| --- | --- | --- |
| [`Plan.tsx`](../apps/web/src/editor/cad/Plan.tsx) | Renders the interactive SVG plan and handles gestures, previews, zoom and selection. | `apps/web/src/editor/Plan.tsx` |
| [`PanelLabels.tsx`](../apps/web/src/editor/cad/PanelLabels.tsx) | Inspector controls for panel label format, order and reset. | — |
| [`Site.tsx`](../apps/web/src/editor/cad/Site.tsx) | Displays site geometry, layer visibility, dimensions and measurement references. | `apps/web/src/editor/Site.tsx` |
| [Roof geometry](../apps/web/src/editor/cad/roofGeometry.ts) and [direct editing](../apps/web/src/editor/cad/RoofEditor.tsx) | Outline resizing, dimension entry and drag previews. | — |
| [Roof controls](../apps/web/src/editor/cad/roof-editor.css) | Resize handles and exact measurement dialog styles. | — |
| [`RoofControls.tsx`](../apps/web/src/editor/cad/RoofControls.tsx) | Roof dimensions, boundary and clearance controls. | `apps/web/src/editor/RoofControls.tsx` |
| [`CadTools.tsx`](../apps/web/src/editor/cad/CadTools.tsx) | Commands for editing and aligning selections and choosing rows and columns. | `apps/web/src/editor/CadTools.tsx` |
| [Panel groups](../apps/web/src/editor/cad/panelGroups.ts) | Named panel selection, merging and ungrouping across structures. | — |
| [Panel movement](../apps/web/src/editor/cad/panelMove.ts) | Moves selected panels, fits split frames and updates cable bends. | — |
| [`cad.ts`](../apps/web/src/editor/cad/cad.ts) | Bounds, grouped selection, placement checks, transforms and paste logic. | `apps/web/src/editor/cad.ts` |
| [`sweep.ts`](../apps/web/src/editor/cad/sweep.ts) | Finds panels intersected by a pointer sweep in traversal order. | `apps/web/src/editor/sweep.ts` |
| [`useEditing.ts`](../apps/web/src/editor/cad/useEditing.ts) | Acquires, refreshes and releases the editor's write lock. | `apps/web/src/editor/useEditing.ts` |
| [`useFrame.ts`](../apps/web/src/editor/cad/useFrame.ts) | Schedules the latest preview for an animation frame and clears pending work. | `apps/web/src/editor/useFrame.ts` |
| [`editor.css`](../apps/web/src/editor/cad/editor.css) | Base drawing and editor control styles. | `apps/web/src/editor/editor.css` |
| [`advanced.css`](../apps/web/src/editor/cad/advanced.css) | Additional CAD, site and array tool styles. | `apps/web/src/editor/advanced.css` |

### `apps/web/src/editor/layout/`

Array placement, optimization and mounting.

| File | Purpose | Former path |
| --- | --- | --- |
| [`Arrays.tsx`](../apps/web/src/editor/layout/Arrays.tsx) | Row, column and area placement, orientation, polarity and grid previews. | `apps/web/src/editor/Arrays.tsx` |
| [`Planner.tsx`](../apps/web/src/editor/layout/Planner.tsx) | Optimization inputs, candidate comparison and applying a selected layout. | `apps/web/src/editor/Planner.tsx` |
| [`planner.css`](../apps/web/src/editor/layout/planner.css) | Planner controls and proposal comparison. | `apps/web/src/editor/planner.css` |
| [`RowTilt.tsx`](../apps/web/src/editor/layout/RowTilt.tsx) and [`row-tilt.css`](../apps/web/src/editor/layout/row-tilt.css) | Shared 2D and 3D row angle and facing controls. | — |
| [`StructureControls.tsx`](../apps/web/src/editor/layout/StructureControls.tsx) | Mounting frame creation and editing controls. | `apps/web/src/editor/StructureControls.tsx` |
| [`structures.ts`](../apps/web/src/editor/layout/structures.ts) | Mounting geometry, placement, membership and frame transforms. | `apps/web/src/editor/structures.ts` |

### `apps/web/src/editor/electrical/`

Wiring, inverter input assignment and engineering checks.

| File | Purpose | Former path |
| --- | --- | --- |
| [`inverterCard.tsx`](../apps/web/src/editor/electrical/inverterCard.tsx) and [`wireColors.ts`](../apps/web/src/editor/electrical/wireColors.ts) | Inverter symbols, port positions and color assignments. | — |
| [`ElectricalControls.tsx`](../apps/web/src/editor/electrical/ElectricalControls.tsx) | Connection modes, string controls and wiring instructions. | `apps/web/src/editor/ElectricalControls.tsx` |
| [`EngineeringDesk.tsx`](../apps/web/src/editor/electrical/EngineeringDesk.tsx) | Engineering inputs, combiners, conductor schedules and computed findings. | `apps/web/src/editor/EngineeringDesk.tsx` |
| [`ScheduleFields.tsx`](../apps/web/src/editor/electrical/ScheduleFields.tsx) | Engineering entry forms, revision selection and conversion to manual values. | — |
| [`PrimaryEquipment.tsx`](../apps/web/src/editor/electrical/PrimaryEquipment.tsx) | Primary module and inverter selection with tracker and geometry checks. | — |
| [`SeriesTools.tsx`](../apps/web/src/editor/electrical/SeriesTools.tsx) | Inspector commands to select, edit and reset individual panel cables. | — |
| [`Inverter.tsx`](../apps/web/src/editor/electrical/Inverter.tsx) | Inverter properties, MPPT connections and panel selection. | `apps/web/src/editor/Inverter.tsx` |
| [`Validation.tsx`](../apps/web/src/editor/electrical/Validation.tsx) | Equipment ratings editor and validation results. | `apps/web/src/editor/Validation.tsx` |
| [Cable paths](../apps/web/src/editor/electrical/cablePaths.ts) | Shared series routes, right-angle moves, section selection and bend repair. | — |
| [Cable spacing](../apps/web/src/editor/electrical/CableSpacing.tsx) | Shared spacing preference and adjustment of the last snapped route. | — |
| [Cable section](../apps/web/src/editor/electrical/CableSection.tsx) | Selects a run and sets a specific plan coordinate in either view. | — |
| [Cable alignment](../apps/web/src/editor/electrical/cableSnap.ts) | Shared X/Y snap targets and guide geometry for electrical and 3D editing. | — |
| [`WiringLayer.tsx`](../apps/web/src/editor/electrical/WiringLayer.tsx) | Draws wiring, terminals, string sequence and interactive route handles. | `apps/web/src/editor/WiringLayer.tsx` |
| [`useWiring.ts`](../apps/web/src/editor/electrical/useWiring.ts) | Manages string tracing, confirmations, connections and cable path editing. | `apps/web/src/editor/useWiring.ts` |
| [`wiring.ts`](../apps/web/src/editor/electrical/wiring.ts) | Wiring tools, circuit creation and routing helpers. | `apps/web/src/editor/wiring.ts` |
| [`engineering.css`](../apps/web/src/editor/electrical/engineering.css) | Engineering desk controls and tables. | `apps/web/src/editor/engineering.css` |
| [`validation.css`](../apps/web/src/editor/electrical/validation.css) | Validation panels and finding styles. | `apps/web/src/editor/validation.css` |

### `apps/web/src/editor/sld/`

Single-line diagram editing and local image output.

| File | Purpose | Former path |
| --- | --- | --- |
| [`SingleLine.tsx`](../apps/web/src/editor/sld/SingleLine.tsx) | Diagram editor state, generated connections, annotations and revision controls. | `apps/web/src/editor/SingleLine.tsx` |
| [`SheetCanvas.tsx`](../apps/web/src/editor/sld/SheetCanvas.tsx) | Interactive diagram sheet, symbols, paths and handles. | `apps/web/src/editor/SheetCanvas.tsx` |
| [`sheetExport.ts`](../apps/web/src/editor/sld/sheetExport.ts) | Exports SVG or PNG without editing handles. | `apps/web/src/editor/sheetExport.ts` |
| [`sheet.css`](../apps/web/src/editor/sld/sheet.css) | Diagram canvas and controls. | `apps/web/src/editor/sheet.css` |

### `apps/web/src/editor/studies/`

Production analysis and the three-dimensional site model.

| File | Purpose | Former path |
| --- | --- | --- |
| [`Analysis.tsx`](../apps/web/src/editor/studies/Analysis.tsx) | Weather inputs, saved scenarios and production comparisons. | `apps/web/src/editor/Analysis.tsx` |
| [`FlowStudy.tsx`](../apps/web/src/editor/studies/FlowStudy.tsx) | Wired simulation settings, interactive profiles and energy balances. | — |
| [`SolarStudy.tsx`](../apps/web/src/editor/studies/SolarStudy.tsx) | Shared study state, site coordinates, time controls and shadow study UI. | `apps/web/src/editor/SolarStudy.tsx` |
| [3D dragging](../apps/web/src/editor/studies/dragSite.ts) | Maps pointer gestures to drawing coordinates and manages previews, cancellation and release. | — |
| [Site cable inspector](../apps/web/src/editor/studies/SiteCableInspector.tsx) | Picks a specific DC lead or jumper and edits its sections in 3D. | — |
| [3D cable editing](../apps/web/src/editor/studies/cableDrag.ts) | Picks projected cable sections and writes aligned routes to the drawing. | — |
| [3D panel selection](../apps/web/src/editor/studies/panelSelection.ts) | Projects module centres into the selection rectangle and manages pointer capture. | — |
| [Compact control styling](../apps/web/src/editor/workspace/density.css) | Toolbar sizes, selection rectangle and bulk tilt controls. | — |
| [Site wiring](../apps/web/src/editor/studies/siteWiring.ts) | Projects links and cable bends onto the 3D site and renders visible and obscured segments. | — |
| [`ThreeSite.tsx`](../apps/web/src/editor/studies/ThreeSite.tsx) | Lazy-loaded Three.js scene, equipment geometry, selection and sun display. | `apps/web/src/editor/ThreeSite.tsx` |
| [`study.css`](../apps/web/src/editor/studies/study.css) | Study controls, result panels and scene layout. | `apps/web/src/editor/study.css` |

### `apps/web/src/editor/revisions/`

History, review and draft recovery.

| File | Purpose | Former path |
| --- | --- | --- |
| [`Reviews.tsx`](../apps/web/src/editor/revisions/Reviews.tsx) | Compare, review, restore, branch and publish saved versions. | `apps/web/src/editor/Reviews.tsx` |
| [`Presentation.tsx`](../apps/web/src/editor/revisions/Presentation.tsx) | Read-only client presentation, access link and roof preview. | `apps/web/src/editor/Presentation.tsx` |
| [`records.ts`](../apps/web/src/editor/revisions/records.ts) | Records changed entities with the corresponding edit. | `apps/web/src/editor/records.ts` |
| [`revisionDiff.ts`](../apps/web/src/editor/revisions/revisionDiff.ts) | Computes differences between saved drawing snapshots. | `apps/web/src/editor/revisionDiff.ts` |
| [`useRecovery.tsx`](../apps/web/src/editor/revisions/useRecovery.tsx) | Persists browser drafts and offers restore, copy or discard actions. | `apps/web/src/editor/Recovery.tsx` |
| [`reviews.css`](../apps/web/src/editor/revisions/reviews.css) | History, version comparisons and presentation views. | `apps/web/src/editor/reviews.css` |

### `apps/web/src/editor/exports/`

Document generation, downloads and design archives.

| File | Purpose | Former path |
| --- | --- | --- |
| [`Exports.tsx`](../apps/web/src/editor/exports/Exports.tsx) | Configures saved revision exports, manages jobs and previews JSON imports. | `apps/web/src/editor/Exports.tsx` |
| [`PdfPages.tsx`](../apps/web/src/editor/exports/PdfPages.tsx) | Lazy PDF renderer with page navigation and zoom. | `apps/web/src/editor/PdfPages.tsx` |
| [`exportPlan.ts`](../apps/web/src/editor/exports/exportPlan.ts) | Creates a local image from the current SVG plan. | `apps/web/src/editor/exportPlan.ts` |
| [`exports.css`](../apps/web/src/editor/exports/exports.css) | Export settings, preview area and job history. | `apps/web/src/editor/exports.css` |

## API

`apps/api/` is the NestJS and PostgreSQL service. HTTP handlers call the existing services and domain functions. Browser code uses specific shared TypeScript modules and types. Shared browser code must remain free of Node-only runtime dependencies.

### `apps/api/`

Service configuration and contract.

| File | Purpose |
| --- | --- |
| [`package.json`](../apps/api/package.json) | NestJS runtime, database, identity, compiler and migration dependencies and scripts. |
| [`tsconfig.json`](../apps/api/tsconfig.json) | API CommonJS build, source root, decorator metadata and dist output. |
| [`drizzle.config.ts`](../apps/api/drizzle.config.ts) | Schema source and Drizzle migration output paths. |
| [`openapi.json`](../apps/api/openapi.json) | Generated HTTP contract consumed by the browser type generator. |

### `apps/api/src/`

Server startup, transport and stable shared entry points.

| File | Purpose |
| --- | --- |
| [`main.ts`](../apps/api/src/main.ts) | Composes modules and middleware, serves API docs and generates OpenAPI. |
| [`migrate.ts`](../apps/api/src/migrate.ts) | One-shot database role setup and migration runner. |
| [`database.ts`](../apps/api/src/database.ts) | Runtime PostgreSQL pool, scoped Drizzle transactions and readiness checks. |
| [`health.module.ts`](../apps/api/src/health.module.ts) | Liveness and authenticated readiness routes. |
| [`http.ts`](../apps/api/src/http.ts) | Shared DTOs, validation, request IDs and error responses. |
| [`catalog.ts`](../apps/api/src/catalog.ts) | Compatibility entry for equipment types and catalog operations. |
| [`project-fields.ts`](../apps/api/src/project-fields.ts) | Compatibility entry for project, site and client contracts. |

### `apps/api/src/projects/`

Project, client, site and catalog operations.

| File | Purpose | Former path |
| --- | --- | --- |
| [`controller.ts`](../apps/api/src/projects/controller.ts) | Workspace routes for project records, sites, files, catalog revisions and lifecycle actions. | `apps/api/src/projects.ts` |
| [`fields.ts`](../apps/api/src/projects/fields.ts) | Project fields, site and client shapes, statuses and validation rules. | `apps/api/src/project-fields.ts` |
| [`catalog.ts`](../apps/api/src/projects/catalog.ts) | Equipment validation, examples, global and private revisions and rating checks. | `apps/api/src/catalog.ts` |
| [`attachments.ts`](../apps/api/src/projects/attachments.ts) | Filename, canonical base64, signature and image dimension checks. | — |
| [`equipment-types.ts`](../apps/api/src/projects/equipment-types.ts) | Category keys, display names and shared file metadata types. | — |
| [`media.ts`](../apps/api/src/projects/media.ts) | File changes, digest verification, authenticated downloads and drawing reference queries. | — |
| [`catalog-links.ts`](../apps/api/src/projects/catalog-links.ts) | Catalog keys, category mapping, duplicate detection and validation of scheduled ratings. | — |
| [`estimates.ts`](../apps/api/src/projects/estimates.ts) | Workspace-scoped estimate API and source-version checks. | — |
| [`pricing.ts`](../apps/api/src/projects/pricing.ts) | Shared AED estimate arithmetic, annual value and simple payback. | — |

### `apps/api/src/operations/`

Shared operational services.

| File | Purpose |
| --- | --- |
| [`redis.ts`](../apps/api/src/operations/redis.ts) | Redis connection, shared throttle counters and outage handling. |
| [`release.ts`](../apps/api/src/operations/release.ts) | Verifies ordered ledger entries and provides API, schema and build diagnostics. |
| [`telemetry.ts`](../apps/api/src/operations/telemetry.ts) | Structured request logs, bounded latency samples and operator alerts. |

### `apps/api/src/identity/`

Authentication and membership boundaries.

| File | Purpose |
| --- | --- |
| [`module.ts`](../apps/api/src/identity/module.ts) | Registers identity services, controllers and guards. |
| [`auth.ts`](../apps/api/src/identity/auth.ts) | Registration, verification, password recovery, sessions and MFA routes. |
| [`access.ts`](../apps/api/src/identity/access.ts) | Resolves authenticated principals, workspace permissions and API key metering. |
| [`store.ts`](../apps/api/src/identity/store.ts) | Identity database transactions, grants, tokens, verification mail and identity events. |
| [`team.ts`](../apps/api/src/identity/team.ts) | Organization, workspace, role, invitation, membership and API key operations. |

### `apps/api/src/platform/`

Subscriptions and the operator boundary.

| File | Purpose |
| --- | --- |
| [`controllers.ts`](../apps/api/src/platform/controllers.ts) | Subscription requests, signed provider events and guarded administration endpoints. |
| [`billing.ts`](../apps/api/src/platform/billing.ts) | Plan validation, trials, scheduled changes, receipts and lifecycle reconciliation. |
| [`store.ts`](../apps/api/src/platform/store.ts) | Platform database pool, operator check, request schemas and audit writes. |

### `apps/api/src/exports/`

Report orchestration and verified file delivery.

| File | Purpose |
| --- | --- |
| [`controller.ts`](../apps/api/src/exports/controller.ts) | Queues exports, controls jobs, signs downloads and checks JSON imports. |
| [`options.ts`](../apps/api/src/exports/options.ts) | Shared labels, output extensions, sheet choices and settings. |
| [`source.ts`](../apps/api/src/exports/source.ts) | Captures versioned export inputs, project context, geometry, studies and hashes. |

### `apps/api/src/drawings/`

Drawing contracts, calculations, module registration and service layer.

| File | Purpose |
| --- | --- |
| [`module.ts`](../apps/api/src/drawings/module.ts) | Registers the drawing, project, layout, simulation, review and export controllers and providers. |
| [`service.ts`](../apps/api/src/drawings/service.ts) | Validates drawing requests and delegates reads and writes to the repository. |
| [`schema.ts`](../apps/api/src/drawings/schema.ts) | Drizzle table definitions used across workspaces, drawings, catalog, analysis and exports. |
| [`validation.ts`](../apps/api/src/drawings/validation.ts) | Validates drawing payloads, object references and saved diagram consistency. |
| [`geometry.ts`](../apps/api/src/drawings/geometry.ts) | Polygon validity, placement constraints, panels, exclusions and site regions. |
| [`plan-geometry.ts`](../apps/api/src/drawings/plan-geometry.ts) | Shared panel dimensions, terminals, sockets, cable paths and measurement resolution. |
| [`layout-types.ts`](../apps/api/src/drawings/layout-types.ts) | Shared optimizer settings, options and design alternatives. |
| [`engineering-schema.ts`](../apps/api/src/drawings/engineering-schema.ts) | Validation schemas for the electrical network, components and conductor data. |
| [`numbering.ts`](../apps/api/src/drawings/numbering.ts) | Consistent panel labels for the editor and exported plans. |
| [`engineering.ts`](../apps/api/src/drawings/engineering.ts) | Engineering report calculations, voltage and current checks, circuits and quantities. |
| [`ratings.ts`](../apps/api/src/drawings/ratings.ts) | Module and inverter ratings, climate inputs and consistency checks. |
| [`sizing.ts`](../apps/api/src/drawings/sizing.ts) | Array power, string sizing and temperature-adjusted electrical checks. |
| [`topology.ts`](../apps/api/src/drawings/topology.ts) | Network relationships, combiner feeds, tracker ports and removal of disconnected references. |
| [`sheet.ts`](../apps/api/src/drawings/sheet.ts) | Diagram symbols, manual links, routing points and reconciliation with the drawing. |
| [`diagram.ts`](../apps/api/src/drawings/diagram.ts) | Constructs single-line diagram blocks, connections, coordinates and notes. |
| [`inclination.ts`](../apps/api/src/drawings/inclination.ts) | Resolves panel tilt and direction for row adjustments, solar geometry and string checks. |
| [`solar.ts`](../apps/api/src/drawings/solar.ts) | Site mesh, solar position, shadow projection and shading calculations. |
| [`spatial.ts`](../apps/api/src/drawings/spatial.ts) | Shared panel capacity and spatial queries for layout, editing and projected shadows. |
| [`yield.ts`](../apps/api/src/drawings/yield.ts) | Weather inputs and monthly energy production estimates. |
| [`power-flow.ts`](../apps/api/src/drawings/power-flow.ts) | Feeder screening and MPPT headroom. |
| [`energy-flow.ts`](../apps/api/src/drawings/energy-flow.ts) | String and inverter output, explicit losses, hourly dispatch and aggregation. |
| [`presentation.ts`](../apps/api/src/drawings/presentation.ts) | Builds the presentation model from a stored revision. |

### `apps/api/src/drawings/controllers/`

Request handling for drawing workflows.

| File | Purpose | Former path |
| --- | --- | --- |
| [`drawings.ts`](../apps/api/src/drawings/controllers/drawings.ts) | Workspace lookup, drawing list, load, engineering, SLD history and save routes. | — |
| [`layout.ts`](../apps/api/src/drawings/controllers/layout.ts) | Layout proposal requests, application, validation and job lifecycle. | `apps/api/src/drawings/layout.ts` |
| [`reviews.ts`](../apps/api/src/drawings/controllers/reviews.ts) | Locks, revisions, review comments, restoration, publication and shared presentation access. | `apps/api/src/drawings/reviews.ts` |
| [`simulations.ts`](../apps/api/src/drawings/controllers/simulations.ts) | Weather validation, study calculation and saved analysis routes. | `apps/api/src/drawings/simulations.ts` |

### `apps/api/src/drawings/layout/`

Layout search algorithms.

| File | Purpose | Former path |
| --- | --- | --- |
| [`optimize.ts`](../apps/api/src/drawings/layout/optimize.ts) | Searches for candidate panel arrangements and applies an accepted proposal. | `apps/api/src/drawings/optimize.ts` |
| [`previews.ts`](../apps/api/src/drawings/layout/previews.ts) | Actor-scoped layout preview storage, expiry, quotas and atomic transitions. | — |
| [`usable.ts`](../apps/api/src/drawings/layout/usable.ts) | Calculates usable area from surface polygons and margins. | `apps/api/src/drawings/usable.ts` |

### `apps/api/src/drawings/persistence/`

Transactional storage and collaboration.

| File | Purpose | Former path |
| --- | --- | --- |
| [`repository.ts`](../apps/api/src/drawings/persistence/repository.ts) | Scoped drawing queries, version checks, equipment checks, revision persistence and events. | `apps/api/src/drawings/repository.ts` |
| [`coordination.ts`](../apps/api/src/drawings/persistence/coordination.ts) | Shared drawing keys, lock checks and activity recording. | `apps/api/src/drawings/coordination.ts` |

## Data changes

`apps/api/drizzle/` contains the ordered SQL history. Keep applied migrations immutable. The SQL history and migration journal determine replay order.

### `apps/api/drizzle/`

Schema and permission migrations.

| File | Purpose |
| --- | --- |
| [`0000_local_designer.sql`](../apps/api/drizzle/0000_local_designer.sql) | Stores the original versioned designer documents. |
| [`0001_sld_revisions.sql`](../apps/api/drizzle/0001_sld_revisions.sql) | Adds stored single-line diagram revisions. |
| [`0002_workspace_scope.sql`](../apps/api/drizzle/0002_workspace_scope.sql) | Adds organizations, workspaces, scoped records, audits and outbox entries. |
| [`0003_identity.sql`](../apps/api/drizzle/0003_identity.sql) | Adds accounts, sessions, memberships, invitations, identity events and role access. |
| [`0004_project_catalog.sql`](../apps/api/drizzle/0004_project_catalog.sql) | Introduces projects, locations, equipment revisions and file storage. |
| [`0005_management.sql`](../apps/api/drizzle/0005_management.sql) | Adds managed clients and project management fields and events. |
| [`0006_design_workspace.sql`](../apps/api/drizzle/0006_design_workspace.sql) | Adds persistent catalog example IDs and drawing workspace support. |
| [`0007_retire_records.sql`](../apps/api/drizzle/0007_retire_records.sql) | Adds retirement and record management support. |
| [`0008_yield_runs.sql`](../apps/api/drizzle/0008_yield_runs.sql) | Stores versioned analysis runs and inputs. |
| [`0009_design_reviews.sql`](../apps/api/drizzle/0009_design_reviews.sql) | Adds design versions, shared views, review activity, comments and edit leases. |
| [`0010_engineering_exports.sql`](../apps/api/drizzle/0010_engineering_exports.sql) | Adds the export queue, artifact storage, role grants and scope policies. |
| [`0011_platform.sql`](../apps/api/drizzle/0011_platform.sql) | Adds subscription terms, limits, meters, operators, notices and shared equipment. |
| [`0012_shared_catalog.sql`](../apps/api/drizzle/0012_shared_catalog.sql) | Moves examples into the shared catalog and adds organization visibility policies and export indexes. |
| [`0013_equipment_media.sql`](../apps/api/drizzle/0013_equipment_media.sql) | Immutable catalog files, revision references, access policies and storage metering. |
| [`0014_estimates.sql`](../apps/api/drizzle/0014_estimates.sql) | Append-only estimate revisions and workspace access policy. |
| [`0015_release_diagnostics.sql`](../apps/api/drizzle/0015_release_diagnostics.sql) | Provides restricted, read-only migration ledger access. |

### `apps/api/drizzle/meta/`

Drizzle generation metadata. Each numbered snapshot records the schema corresponding to the migration with the same prefix.

| File | Purpose |
| --- | --- |
| [`_journal.json`](../apps/api/drizzle/meta/_journal.json) | Ordered migration ledger, including the SQL-only platform migration. |
| [`0000_snapshot.json`](../apps/api/drizzle/meta/0000_snapshot.json) | Schema snapshot after local designer storage. |
| [`0001_snapshot.json`](../apps/api/drizzle/meta/0001_snapshot.json) | Schema snapshot after SLD history. |
| [`0002_snapshot.json`](../apps/api/drizzle/meta/0002_snapshot.json) | Schema snapshot after workspace scoping. |
| [`0003_snapshot.json`](../apps/api/drizzle/meta/0003_snapshot.json) | Schema snapshot after identity. |
| [`0004_snapshot.json`](../apps/api/drizzle/meta/0004_snapshot.json) | Schema snapshot after project and catalog storage. |
| [`0005_snapshot.json`](../apps/api/drizzle/meta/0005_snapshot.json) | Schema snapshot after project management. |
| [`0006_snapshot.json`](../apps/api/drizzle/meta/0006_snapshot.json) | Schema snapshot after design workspace support. |
| [`0007_snapshot.json`](../apps/api/drizzle/meta/0007_snapshot.json) | Schema snapshot after record retirement. |
| [`0008_snapshot.json`](../apps/api/drizzle/meta/0008_snapshot.json) | Schema snapshot after yield runs. |
| [`0009_snapshot.json`](../apps/api/drizzle/meta/0009_snapshot.json) | Schema snapshot after review and collaboration. |
| [`0010_snapshot.json`](../apps/api/drizzle/meta/0010_snapshot.json) | Schema snapshot after engineering exports. |

## Workers and packages

`apps/worker/` runs the optional Redis queue. `apps/exporter/` consumes the PostgreSQL report queue. `packages/` holds reusable build settings and the sample design source.

### `apps/worker/`

Queue package.

| File | Purpose |
| --- | --- |
| [`package.json`](../apps/worker/package.json) | Worker scripts and BullMQ dependencies. |

### `apps/worker/src/`

Redis-backed worker and verification.

| File | Purpose |
| --- | --- |
| [`queue.mjs`](../apps/worker/src/queue.mjs) | Shared queue name and connection settings. |
| [`main.mjs`](../apps/worker/src/main.mjs) | Starts and stops the queue processor. |
| [`check.mjs`](../apps/worker/src/check.mjs) | Submits a probe job and verifies its reply. |

### `apps/exporter/`

Standalone Python document renderer.

| File | Purpose |
| --- | --- |
| [`.dockerignore`](../apps/exporter/.dockerignore) | Limits exporter build inputs to Python source and locked dependencies. |
| [`Dockerfile`](../apps/exporter/Dockerfile) | Python runtime, dependency installation, non-root process and entry point. |
| [`requirements.txt`](../apps/exporter/requirements.txt) | Pinned PDF, spreadsheet, image, CAD and PostgreSQL dependencies. |
| [`worker.py`](../apps/exporter/worker.py) | Claims jobs, renews leases, publishes artifact hashes and handles expiry. |
| [`draw.py`](../apps/exporter/draw.py) | Drawing primitives, branding, plan layout, scaling and SVG output. |
| [`render.py`](../apps/exporter/render.py) | Composes reports, proposals, diagrams, tables, images and handover packages. |
| [`schedules.py`](../apps/exporter/schedules.py) | Generates tabular data, workbooks, materials and DXF geometry. |

### `packages/config/`

Shared TypeScript defaults.

| File | Purpose |
| --- | --- |
| [`package.json`](../packages/config/package.json) | Names the configuration workspace. |
| [`tsconfig.base.json`](../packages/config/tsconfig.base.json) | Defines the shared compilation target, strictness and casing rules. |

### `packages/designer-core/`

Sample design package.

| File | Purpose |
| --- | --- |
| [`package.json`](../packages/designer-core/package.json) | Names the package and defines its type check. |
| [`tsconfig.json`](../packages/designer-core/tsconfig.json) | Compiler options for the shared sample code. |

### `packages/designer-core/src/`

Shared reference layout and illustration source.

| File | Purpose |
| --- | --- |
| [`sample.ts`](../packages/designer-core/src/sample.ts) | Defines the reference panel arrangement and circuit sheet generator. |

## Operations

The repository root controls installation, orchestration and test discovery. Each application keeps its own compiler options. The CI workflow under `.github/` verifies the workspaces together.

### Repository root

Repository entry points and project-wide configuration.

| File | Purpose |
| --- | --- |
| [`README.md`](../README.md) | Local startup, release notes and links to operating instructions. |
| [`package.json`](../package.json) | npm workspace membership, shared development dependencies and top-level commands. |
| [`package-lock.json`](../package-lock.json) | Exact npm dependency graph used by clean installations. |
| [`playwright.config.ts`](../playwright.config.ts) | Browser suite discovery, base URL and trace collection. |
| [`compose.yaml`](../compose.yaml) | Service definitions, build contexts, health checks, networks and persistent volumes. |
| [`compose.release.yaml`](../compose.release.yaml) | Selects the API, migrator, worker, exporter and web images for a release. |
| [`compose.prebuilt.yaml`](../compose.prebuilt.yaml) | Compose overrides for starting services from prebuilt artifacts. |
| [`.env.example`](../.env.example) | Local configuration template. The setup script fills secret values in a private copy. |
| [`.nvmrc`](../.nvmrc) | Pins Node for release checks. |
| [`pre-commit`](../.githooks/pre-commit) | Runs the source check when the local Git hook is enabled. |
| [`.gitattributes`](../.gitattributes) | Enables automatic Git text normalization. |
| [`.gitignore`](../.gitignore) | Excludes generated files, secrets, installation folders and test artifacts. |
| [`.dockerignore`](../.dockerignore) | Excludes local and generated files from Docker build contexts. |

### `.github/workflows/`

Continuous integration.

| File | Purpose |
| --- | --- |
| [`phase-1.yml`](../.github/workflows/phase-1.yml) | Installs dependencies and verifies builds, tests, generated contracts and service startup. |

### `infrastructure/`

Service packaging and HTTP routing.

| File | Purpose |
| --- | --- |
| [`Dockerfile`](../infrastructure/Dockerfile) | Multi-stage build for the SolarCAD services and supporting jobs. |
| [`nginx.conf`](../infrastructure/nginx.conf) | Serves the browser bundles, handles deep links and forwards API requests. |

### `scripts/`

Commands for developers, test environments and local operators.

| File | Purpose |
| --- | --- |
| [`setup.mjs`](../scripts/setup.mjs) | Initializes local configuration with random secrets and handles existing settings. |
| [`reference-seed.mjs`](../scripts/reference-seed.mjs) | Builds a reproducible reference project and drawing for the sample sheets. |
| [`roof-sheet.mjs`](../scripts/roof-sheet.mjs) | Renders the reference roof layout as SVG. |
| [`seed.mjs`](../scripts/seed.mjs) | Writes generated drawing assets and sample data used at startup. |
| [`compose-smoke.mjs`](../scripts/compose-smoke.mjs) | Exercises service startup and availability with Compose. |
| [`release/source.mjs`](../scripts/release/source.mjs) | Checks staged blobs, filenames and npm dependency integrity. |
| [`release/reproduce.mjs`](../scripts/release/reproduce.mjs) | Compares clean builds of a committed revision. |
| [`release/build.mjs`](../scripts/release/build.mjs) | Builds a named candidate image set for staging. |
| [`release/stack.mjs`](../scripts/release/stack.mjs) | Isolates disposable Compose projects and recovery volumes from the source database. |
| [`release/backup.mjs`](../scripts/release/backup.mjs) | Runs backup, verification and durable restore commands. |
| [`release/snapshot.mjs`](../scripts/release/snapshot.mjs) | Writes and verifies archive manifests and streaming SHA-256 checksums. |
| [`release/integrity.mjs`](../scripts/release/integrity.mjs) | Checks row digests, revision links, equipment, media and unscoped access. |
| [`release/workflow.mjs`](../scripts/release/workflow.mjs) | Seeds a synthetic project through the API and reopens the approved export and draft. |
| [`release/rehearse.mjs`](../scripts/release/rehearse.mjs) | Rehearses recovery, upgrade and rollback, then records timings. |
| [`phase2-test.mjs`](../scripts/phase2-test.mjs) | Runs isolated migration, access, project, drawing, billing and export checks with an optional browser suite. |
| [`platform-operator.mjs`](../scripts/platform-operator.mjs) | Manages platform operator grants for verified accounts. |
| [`sandbox-owner.mjs`](../scripts/sandbox-owner.mjs) | Prepares the local sandbox owner account. |

## Tests

Run `npm test` for the unit entry point. The foundation runner loads the integration helpers and injects the runtime probe into its container. Browser helpers share the Playwright directory with the specs so existing spec paths and discovery order stay stable.

### `tests/`

Suite entry points, service probes and the independent numerical reference.

| File | Purpose |
| --- | --- |
| [`source.test.mjs`](../tests/source.test.mjs) | Tests source checks, partial staging and redaction. |
| [`release/contract.test.cjs`](../tests/release/contract.test.cjs) | Jest checks for OpenAPI probe security, ledger ordering, line endings and schema drift. |
| [`baseline.test.mjs`](../tests/baseline.test.mjs) | Vitest entry for reference data, changes between revisions and the two case collections. |
| [`phase2-runtime.cjs`](../tests/phase2-runtime.cjs) | Exercises database restrictions and transactions inside the API container. |
| [`phase13-runtime.cjs`](../tests/phase13-runtime.cjs) | Checks Redis preview scope, concurrent transitions and rate limits in the disposable API container. |
| [`services.mjs`](../tests/services.mjs) | Checks the running web service, reference assets and API. |
| [`reference-yield.py`](../tests/reference-yield.py) | Computes independent reference values for the synthetic production scenario. |

### `tests/unit/`

Case collections imported by the Vitest entry.

| File | Purpose | Former path |
| --- | --- | --- |
| [`engineering-cases.mjs`](../tests/unit/engineering-cases.mjs) | Verifies engineering and electrical calculations with sample inputs. | `tests/engineering-cases.mjs` |
| [`solar-cases.mjs`](../tests/unit/solar-cases.mjs) | Verifies solar position, shade and production calculations. | `tests/solar-cases.mjs` |
| [`scale-cases.mjs`](../tests/unit/scale-cases.mjs) | Spatial query equivalence, dense overlap and projection regression tests. | — |
| [`flow-cases.mjs`](../tests/unit/flow-cases.mjs) | Power and energy conservation, clipping, feeders, pricing and workbook checks. | — |

### `tests/integration/`

End-to-end service scenarios called by the foundation runner.

| File | Purpose | Former path |
| --- | --- | --- |
| [`identity.mjs`](../tests/integration/identity.mjs) | Exercises accounts, verification mail, invitations, access and authentication recovery. | `tests/identity.mjs` |
| [`collaboration.mjs`](../tests/integration/collaboration.mjs) | Verifies review permissions, shared views, edit locks and restored versions. | `tests/collaboration.mjs` |
| [`exports.mjs`](../tests/integration/exports.mjs) | Checks exported formats, source revisions, content hashes and document attachments. | `tests/exports.mjs` |
| [`platform.mjs`](../tests/integration/platform.mjs) | Checks operator permissions, plan revisions, quotas, lifecycle events and subscription isolation. | `tests/platform.mjs` |

### `tests/performance/`

Benchmarks run in an isolated test stack.

| File | Purpose |
| --- | --- |
| [`scale.mjs`](../tests/performance/scale.mjs) | Concurrent tenant saves, exports and timed Playwright scenarios through 5,000 modules. |

### `tests/browser/`

Playwright fixtures, scenario helpers and browser specifications.

| File | Purpose |
| --- | --- |
| [Site editing tests](../tests/browser/site-edit.spec.ts) | Verifies grouped movement, mounting, cable snapping, cancellation and saved drawings. |
| [`compact.spec.ts`](../tests/browser/compact.spec.ts) | Compact CAD placement, string review, cable editing, MPPT ports and independent row tilt. |
| [`authenticated.ts`](../tests/browser/authenticated.ts) | Supplies a fresh verified user, workspace session and mail fixture to signed-in tests. |
| [`engineering.ts`](../tests/browser/engineering.ts) | Shared browser scenario for electrical design and equipment checks. |
| [`study.ts`](../tests/browser/study.ts) | Shared scenario for inverter connections, the 3D view and production estimates. |
| [`accounts.spec.ts`](../tests/browser/accounts.spec.ts) | Registration, verification, workspace selection and sign-out. |
| [`release.spec.ts`](../tests/browser/release.spec.ts) | Checks the approved project, simulation and archive against the API, plus keyboard and touch navigation in three browsers. |
| [`billing.spec.ts`](../tests/browser/billing.spec.ts) | Trial, invoice, cancellation, operator access, plans and notices. |
| [`startup.spec.ts`](../tests/browser/startup.spec.ts) | Reference sheets, API availability and mobile sizing. |
| [`management.spec.ts`](../tests/browser/management.spec.ts) | Directory preferences, linked clients, project lifecycle and mobile screens. |
| [`equipment.spec.ts`](../tests/browser/equipment.spec.ts) | Full-size PDF publication, image replacement and mobile equipment cards. |
| [`projects.spec.ts`](../tests/browser/projects.spec.ts) | Site coordinates, catalog revisions, history and search. |
| [`connected.spec.ts`](../tests/browser/connected.spec.ts) | Checks linked equipment, saved revisions, usage history, tracker changes and cable edits. |
| [`reports.spec.ts`](../tests/browser/reports.spec.ts) | Wired scenarios, battery usage, workbook downloads and estimate lifecycle. |
| [`workspace.spec.ts`](../tests/browser/workspace.spec.ts) | Search, saved drawing navigation and diagram history. |
| [`designer5.spec.ts`](../tests/browser/designer5.spec.ts) | Designer commands, archive and restore, record links, sweep selection and string confirmation. |
| [`editor.spec.ts`](../tests/browser/editor.spec.ts) | Roof fill, equipment editing, persistence, drag behavior and conflicting drafts. |
| [`advanced.spec.ts`](../tests/browser/advanced.spec.ts) | Grid and area placement, measurements, layers, anchors, undo and recovery. |
| [`cad.spec.ts`](../tests/browser/cad.spec.ts) | Box selection, grouping, copying, locking, alignment and rotation. |
| [`structures.spec.ts`](../tests/browser/structures.spec.ts) | Mounting, movement, duplication, collision handling and wire preservation. |
| [`optimizer.spec.ts`](../tests/browser/optimizer.spec.ts) | Compares and applies proposals and checks stale and cancelled work. |
| [`ribbon.spec.ts`](../tests/browser/ribbon.spec.ts) | Ribbon commands, toggles, coordinates and shortcut actions. |
| [`wiring.spec.ts`](../tests/browser/wiring.spec.ts) | Manual and automatic strings, cable editing, input connections and analysis. |
| [`sizing.spec.ts`](../tests/browser/sizing.spec.ts) | Equipment limits, validation, saved ratings, bus configuration and string previews. |
| [`sld.spec.ts`](../tests/browser/sld.spec.ts) | Single-line changes, routing, revision history, arrangement and export. |
| [`revisions.spec.ts`](../tests/browser/revisions.spec.ts) | Publishing, review, restoration, locks and inverter port assignment. |
| [`exports.spec.ts`](../tests/browser/exports.spec.ts) | Output generation, preview, downloads and archive validation. |

## Documentation

### `docs/`

Design history, operating instructions and feature acceptance notes.

| File | Purpose |
| --- | --- |
| [`structure.md`](../docs/structure.md) | Initial findings, adopted structure, naming decisions and preservation checks. |
| [`file-guide.md`](../docs/file-guide.md) | Directory and file reference with links and a list of former paths. |
| [`architecture.md`](../docs/architecture.md) | Original platform and data design proposal, retained as historical context. |
| [`roadmap.md`](../docs/roadmap.md) | Delivery plan and local acceptance criteria. |
| [`solarwise-audit.md`](../docs/solarwise-audit.md) | Historical reference observations for the independent designer. |
| [`phase-2.md`](../docs/phase-2.md) | Database, migrations, service setup and API checks. |
| [`phase-3.md`](../docs/phase-3.md) | Accounts, organizations, permissions and workspace isolation. |
| [`phase-4.md`](../docs/phase-4.md) | Projects, sites, coordinates and equipment catalogs. |
| [`phase-4b.md`](../docs/phase-4b.md) | Project management screens and workflows. |
| [`phase-5.md`](../docs/phase-5.md) | Visual designer navigation and drawing controls. |
| [`phase-6.md`](../docs/phase-6.md) | CAD editing and site modeling walkthrough. |
| [`phase-7.md`](../docs/phase-7.md) | Layout generation, comparison and optimization. |
| [`phase-7b.md`](../docs/phase-7b.md) | CAD ribbon, panel organization and command entry. |
| [`phase-8.md`](../docs/phase-8.md) | Electrical design, sizing and engineering validation. |
| [`phase-9.md`](../docs/phase-9.md) | Three-dimensional site views, shadows, production assumptions and analysis checks. |
| [`phase-10.md`](../docs/phase-10.md) | Revisions, review, publication, editing locks and inverter controls. |
| [`phase-11.md`](../docs/phase-11.md) | Reports, supported formats, exports and handover. |
| [`phase-12.md`](../docs/phase-12.md) | Subscriptions, platform operations, permissions, usage and sandbox billing. |
| [`phase-13.md`](../docs/phase-13.md) | Shared equipment, access controls, local performance results and recovery verification. |
| [`phase-13b.md`](../docs/phase-13b.md) | Equipment photo cards, datasheets, supported categories, usage and revision review. |
| [`phase-13cde.md`](../docs/phase-13cde.md) | Workspace filters, equipment schedules, drawing references and CAD workflows. |
| [`phase-15a.md`](../docs/phase-15a.md) | Release source, recovery and reproducibility guide. |
| [`phase-15b.md`](../docs/phase-15b.md) | Compact designer workflow and verification. |
| [`phase-14.md`](../docs/phase-14.md) | Local release results, API procedure, backups, staged deployment, recovery and rollback. |
| [`phase-13fg.md`](../docs/phase-13fg.md) | Electrical and production model assumptions, reporting, estimates and billing readiness. |

## Local and generated files

This inventory describes the project source tree. Git manages `.git/`. Local settings and secrets live in `.env` or private overrides. The setup and build tools own `.local/`, `node_modules/`, service `dist/` folders, TypeScript build caches and `apps/web/public/reference/`. Playwright writes traces and reports to `test-results/` and `playwright-report/`. These machine-specific files are outside the source inventory. Keep the versioned API contracts and migration metadata in their documented locations.
