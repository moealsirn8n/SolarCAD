# SolarCAD

**Release 5.** Use **Output → Review package** for installation drawings, circuit sheets, calculations, schedules and selected evidence. See the [illustrated documentation guide](docs/professional-documentation.md).

See the [repository structure](docs/structure.md) for the architecture review and the [file guide](docs/file-guide.md) for the purpose, location and former path of each file.

**Phase 15A.** The [source and build guide](docs/phase-15a.md) covers the release branch, staged file checks, recovery and two clean builds with `npm run release:reproduce`.

**Phases 15B.1–15B.3.** The [workspace and project guide](docs/phase-15b-workspace.md) covers contextual controls, workspace preferences, portfolio filters, duplication and design comparisons.

**Phase 15B.** The [Visual Designer guide](docs/phase-15b.md) covers the compact toolbar, cable editing, multi-input MPPTs and independent row tilt. Choose **All tools** for the full CAD ribbon used in the earlier walkthroughs.

**Phase 15.** The [private beta plan](docs/roadmap.md#phase-15--private-beta-preparation) keeps UI and workflow improvements active through pilot testing. It covers 15A, 15B, 15C, 15D, 15F, 15I and 15J. Public registration and commercial launch are separate future decisions. See the [15I and 15J pilot guide](docs/phase-15i-j.md) for invitation-only setup, first projects and feedback.

**Phase 14.** The [release and recovery guide](docs/phase-14.md) covers fresh setup, the design approval and export scenario, browser and API checks, staged upgrades, backups and rollback. Operators can inspect the active build and migration status in [System health](http://localhost:4180/admin/?tab=System%20health). The current release has local acceptance evidence. Hosted CI and owner review remain open.

**Phases 13F–13G.** Open [Drawings](http://localhost:4180/drawings) for power-flow screening and wired energy studies, [Reports](http://localhost:4180/reports) for Excel, HTML, PDF printing and saved estimates, or [Billing](http://localhost:4180/billing) to review subscription impact. See the [calculation and reporting guide](docs/phase-13fg.md). Payments remain in sandbox mode.

**Phases 13C–13E.** Filter [projects](http://localhost:4180/projects) by equipment and capacity, check the [catalog](http://localhost:4180/catalog) usage matrix, and apply equipment revisions inside a [drawing](http://localhost:4180/drawings). The [workspace, equipment and CAD guide](docs/phase-13cde.md) covers engineering, numbered panels and individual cable edits.

**Phase 13B.** Publish a card photo and PDF datasheet for every equipment category from [Admin → Equipment](http://localhost:4180/admin/?tab=Equipment) or the [workspace catalog](http://localhost:4180/catalog). The [equipment and workspace guide](docs/phase-13b.md) explains shared and private revisions, file limits and drawing references.

**Phase 13.** Open [Admin → Equipment](http://localhost:4180/admin/?tab=Equipment) to publish shared PV modules and inverters to all current and future organizations. Use [Equipment](http://localhost:4180/catalog) for private models and organization-specific visibility. See [security, scale tests and recovery](docs/phase-13.md) for the 5,000-panel designer, operational metrics and deployment limits.

**Phase 12.** Open [Billing](http://localhost:4180/billing) under **Company settings** to compare plan revisions, try a plan, inspect usage, change intervals or print sandbox invoices. The [operator portal](http://localhost:4180/admin/) is a separate application for authorized platform operators. The [administration and billing guide](docs/phase-12.md) covers local operator grants, quotas, lifecycle, test events and verification. All prices are adjustable sandbox examples in AED. No real payments are collected.

**Phase 11.** Save a drawing, open **Exports**, choose a source revision and generate a drawing set, client proposal, engineering report, CAD file or schedule. Preview individual pages and download files from **Export history**. See the [reports and engineering exports guide](docs/phase-11.md) for handover, JSON round trips, retention and release checks.

**Phase 10.** Open **Revisions** in a saved design to compare versions, branch an alternative, restore a draft, review comments and publish a read-only presentation. **Lock for editing** reserves the drawing. Select an inverter to inspect its MPPT inputs and highlight connected panels. See the [revisions and inverter guide](docs/phase-10.md).

**Phase 9.** Open **3D** for the site model, tilt controls and a local-time shadow study. **Analysis** runs and compares preliminary whole-array yield scenarios using editable monthly weather. The built-in profile is synthetic. See the [3D, shading and simulation guide](docs/phase-9.md) for assumptions and validation.

**Phase 8.** Open **Electrical Design → Engineering** in a drawing or **Engineering → Open electrical engineering** from a project. Configure MPPT ports, combiner wiring, conductors, routes and equipment. **Save revision** captures the drawing and SLD together. See the [engineering walkthrough and limits](docs/phase-8.md). All results are preliminary and require independent engineering review.

**Phase 7B.** The [CAD workspace](docs/phase-7b.md) adds a tabbed ribbon, drawing layers, properties, command entry and movement constraints to the existing designer. Open [Drawings](http://localhost:4180/drawings) and choose a drawing.

**Phase 7.** Open **2D Layout → Auto layout & optimize**. Compare two proposals before adding any panels. See [automatic layout and optimization](docs/phase-7.md) for controls, search limits and the test case.

**Phase 6.** Open [Projects](http://localhost:4180/projects) → Visual Designer → 2D Layout. Use **Generate grid** or **By area** in the left panel, review the preview, then choose **Place panels**. See the [CAD and site walkthrough](docs/phase-6.md).

**Phase 5.** Open a project’s **Visual Designer**. Press **P** to brush-select panels or **S** to trace a string. Release to review, then confirm with **Enter** or cancel with **Escape**. See the [designer walkthrough](docs/phase-5.md).

**Phase 4B.** Sign in to the [dashboard](http://localhost:4180/dashboard). Choose [Projects](http://localhost:4180/projects) → **+ New project** to create a project with a client and site. The [project management walkthrough](docs/phase-4b.md) covers the directory, assignment workflow, maps and current limits.

**Phase 4 local workflow.** Start in [Projects](http://localhost:4180/projects), add a location, select equipment and open the designer. Manage private module and inverter revisions in the [equipment library](http://localhost:4180/catalog). See the [walkthrough and limitations](docs/phase-4.md).

SolarCAD is an independent PV editor with a local workspace and PostgreSQL storage. Open [Workspace](http://localhost:4180/workspace) to search and reopen drawings, or [Visual Designer](http://localhost:4180/) to open the example. [Overview](http://localhost:4180/overview) contains the service monitor and reference sheets.

**Phase 3 local access.** [Create an account](http://localhost:4180/register) and verify through the [local mail catcher](http://localhost:4182). Sign in and use **Team** for invitations, roles and workspace creation, or **Account** for device sessions, MFA and scoped API keys. Only test data belongs on this development installation. All local email appears in the shared mail catcher.

Legacy drawings are kept separately in the local sandbox. New registrations have no automatic access. See [Phase 3 operations](docs/phase-3.md) for explicit sandbox assignment, test instructions and remaining production work.

## Test the designer

The CAD toolbar is available in **2D Layout** and **Electrical Design**. Open **Shortcuts** at the right end of the toolbar for the keyboard reference.

| Action | How to use it |
| --- | --- |
| Select | Drag in empty space or press B and drag over object centers. Shift adds and Ctrl toggles. Select a module to reveal **Select row** and **Select column** in the inspector. |
| Group | Select modules, then Ctrl+G to move them as one unit. Ctrl+Shift+G separates them. L locks or unlocks geometry. Groups and locks persist when saved. |
| Copy | Ctrl+C and Ctrl+V copy within the open drawing. Ctrl+D duplicates directly. New items are unlocked and unwired. When the grid is full, a copy can land outside the setback. Move it into place or undo. |
| Align and space | Align X centers a column and Align Y centers a row. Space X/Y distributes three or more units with equal gaps, keeping the outer units fixed. Each group counts as one unit. |
| Move and rotate | Arrow keys move by 1 cm, Shift+arrows by 10 cm. R and Shift+R rotate selected modules together by 90° around their shared center. Edits that introduce panel overlap are rejected. |
| Navigate | H pans, V returns to selection, F fits the drawing and Z locates selected equipment. Ctrl+Z undoes, Ctrl+Shift+Z or Ctrl+Y redoes, and Ctrl+S saves. |

1. Open [Visual Designer](http://localhost:4180/) for the 24-module sample or choose **File → New drawing** for a blank roof. Open **All tools** for the following ribbon controls.
2. Select a module on the plan or in the explorer. Drag to move, Shift-click to multi-select, rotate in the inspector, and use Undo or Redo. The **+ Module** and **+ Inverter** tools place equipment where you click. Use **Select** to return to editing.
3. Use the rectangle or choose **Draw roof**, click at least three corners and select **Finish polygon**. Draw any **Exclusion zone** the same way. Expand **Roof and array** in the inspector to configure setback, exclusion clearance, module spacing and portrait or landscape orientation. **Fill available roof** adds modules to free grid positions. Existing modules and string assignments are preserved. Use **Validation** to review manual placements after changing the roof.
4. Select modules in wiring order, choose **Assign selected modules → New string**, then choose an inverter input. Inspect the result in Electrical Design and Single-line Diagram. Validation reports setback violations, panel overlaps and missing string connections.
5. Click **Save drawing** and bookmark its unique URL. Reload to reopen the saved draft. A stale save from another tab offers **Save a copy**. The local API stores versioned draft updates in the SolarCAD PostgreSQL volume.

The reference drawing uses a 500 W module and a two-input inverter. Each drawing supports up to 500 modules, 20 exclusion zones and 60 corners per polygon. You can choose catalog revisions, model multiple roof faces, edit cable paths and review saved versions. Engineering outputs require independent verification.

## Run locally

Use Node.js 22.22 or newer, npm and Docker with Compose v2 or newer. From this SolarCAD directory run

```sh
npm ci
npm run setup
docker compose up -d --build --wait
```

Open the [Visual Designer](http://localhost:4180). The [workspace overview](http://localhost:4180/overview) contains the reference sheets and API connection check. Existing installations also need `npm run setup` to append the exporter credential. The default Compose stack includes the PostgreSQL-backed export worker. The optional Redis profile runs separately.

The [API liveness endpoint](http://localhost:4181/api/v1/health/live) returns `{"data":{"service":"solarcad-api","status":"ok"}}`. The web app calls it through a same-origin proxy. Liveness checks only the API process. Compose also checks PostgreSQL and uses the protected readiness endpoint to confirm the runtime role and database are ready. See [Swagger](http://localhost:4180/api/v1/docs) and [OpenAPI JSON](http://localhost:4180/api/v1/openapi.json).

`npm run setup` creates a git-ignored `.env` with a database password, runtime and identity passwords, a signing secret and a readiness token. Run setup on existing installations to append missing values. Back up the PostgreSQL volume before upgrading. To configure ports manually, edit `WEB_PORT` and `API_PORT` there. Compose binds web and API to loopback and keeps the database on its private project network. `docker compose down` stops the stack and retains the named database volume. Use the SolarCAD settings and storage exclusively for this project.

## Development and fixtures

For frontend development, leave the Compose API running, stop only the Compose web service and run `npm run dev:web`. For backend changes use `docker compose up -d --build --wait api`. With a separately reachable, migrated PostgreSQL instance, configure PGHOST, PGPORT, PGDATABASE, PGUSER=sc_runtime, PGPASSWORD, IDENTITY_PASSWORD, AUTH_SECRET, SMTP_HOST, WEB_ORIGIN and READINESS_TOKEN for the local API. Run `npm run dev:api` to compile and start it. Recompile with `npm run build -w @solarcad/api` after edits.

`npm run seed` regenerates local reference files. The one-shot Compose migration job upgrades the database before the API starts. The reserved local sandbox holds previously unowned editor drafts with their original IDs and versions. The API never runs migrations. See [Phase 2 operations](docs/phase-2.md).

To enable Redis and the BullMQ worker, run

```sh
docker compose --profile queue up -d --build --wait
docker compose exec worker node apps/worker/src/check.mjs
```

The check enqueues a uniquely identified job and verifies the worker’s reply. Use `docker compose --profile queue down` to stop the stack including the queue services.

## Acceptance

| Command | Expected result |
| --- | --- |
| `npm ci` and `npm run build` | Installs the locked tree, compiles NestJS, checks the sample drawing package and builds the Vite app with both sheets. |
| `npm test` | Vitest checks the generated layout, ordered strings and revision history. |
| `npm run api:generate` | Refresh Swagger JSON and web API types from the NestJS contract. |
| `npm run test:foundation` | Rehearse the database upgrade on a disposable instance. Verify isolation, transactions, API errors, pagination and health checks. Append `-- --browser` to include all browser tests on that instance. |
| `npm run test:smoke` | Builds a randomly named disposable Compose test project with an isolated volume and ephemeral ports. Exercises the real queue, web, API and API stop/restart path. Removes that test project on exit. |
| `npx playwright install chromium` then `npm run test:browser` | With the local stack running, tests sheet navigation, live status, failure/recovery and mobile layout in Chromium. Set `SOLARCAD_WEB_URL` to use another local instance. |
| `docker compose stop api` then `docker compose start api` | On the overview page **Check again** shows **Unavailable**, then **Connected** after restart. Both reference sheets stay accessible. |

## Repository

| Location | Responsibility |
| --- | --- |
| `apps/web` | Workspace, generated API types, visual editor and overview |
| `apps/api` | NestJS workspace, drawings, migrations, OpenAPI and health checks under `/api/v1` |
| `apps/worker` | Optional BullMQ health-job processor |
| `packages/designer-core` | Original SolarCAD sample geometry and single-line sheet |
| `packages/config` | Shared TypeScript configuration |
| `infrastructure`, `compose.yaml` | Independent web/API/worker container targets, reverse proxy and private PostgreSQL/Redis services |
| `scripts`, `tests` | Environment setup, deterministic fixture generation, isolated smoke checks and browser acceptance |


### Mounting structures

In 2D Layout, choose **Draw structure** and drag between two corners. Set columns, rows, orientation, gaps and edge allowance in the inspector, then choose **Add panel rows**. This distributes the existing modules and new rows together, expanding the frame if needed. **Arrange all panels** reapplies spacing without adding modules. **Fit structure to panels** trims the frame to its contents and edge allowance.

To keep an existing layout, select ungrouped modules and choose **Create structure from selection** or **Mount on structure**. The panels retain their positions and electrical assignments. Turn off **Lock panels to structure** to move panels individually. Select the frame in the explorer to move, rotate or duplicate the whole assembly. Copies start unwired. Removing a frame keeps the modules.

Tilt and azimuth are saved design properties. The canvas uses flat module dimensions. Structural loading, support hardware and projected shading are outside this step.


### Electrical Design

Select an existing string, then click the inverter's **M1** or **M2** terminal to connect the pair. With a single unassigned string you can click the free terminal directly. You can also drag a free end onto the matching polarity. Drag a series jumper or inverter lead to add a bend. Use **Drag cables** to adjust handles and double-click a bend to remove it. **Align string terminals** flips the return-row modules to shorten the links while keeping the string sequence. **Reset cable routes** removes manual bends.

On a blank drawing, expand **Roof and array** and choose **Fill available roof**. Switch to **Electrical Design**.

- **Quick connect** previews a string in drag order. Backtrack over the previous module to undo a step. Wired modules are skipped. Press Enter or **Confirm string** to commit.
- **Connect + / −** links opposite free module terminals. Choose an open string end and a matching inverter terminal to assign the pair of leads. The example I10 starts with two MPPTs and one string input each. Use **Engineering → Strings & MPPT** for documented parallel ports or combiner assignments.
- **Auto string** creates serpentine rows or columns from unassigned modules in the selection, or the whole drawing when no modules are selected. The final string can be shorter. The default count of 12 is an editable layout example.
- Select a string in the explorer to rename or reverse it. Drag the string to a free MPPT slot or use **Inverter input**. Deleting a string leaves its modules on the plan.
- **Route +** and **Route −** add bends in order from the module toward the inverter. **Drag cables** moves circular segment handles and square bend handles. **Reset cable routes** restores automatic paths. Changing inverter assignment or reversing a string resets both leads.

Routes are schematic. Review physical cable clearance separately.

### Electrical sizing and validation

Open **Validation**. The reference P500 values give 533 W from Vmp × Imp and 500 W on the nameplate. The editor flags a difference above 1% as a data review prompt. The reference inverter has a maximum DC voltage but lacks operating limits. **Load example values** substitutes synthetic test ratings and cell temperatures. For a project, enter datasheet values for the drawing and press **Apply ratings**, then **Set design temperatures** and **Save drawing**. One profile applies to all modules and inverters, with one input on each of two identical trackers.

Series voltage is the sum of module voltages. String current stays at module STC current. Power uses nameplate watts. The voltage estimate uses V(T) = V(25) × [1 + coefficient × (T − 25) / 100] with separate Voc and Vmp coefficients in %/°C. Cold Voc is checked against module system and inverter maximum voltage. Hot and cold Vmp are screened against the MPPT window. See [PVsyst voltage sizing](https://www.pvsyst.com/help/project-design/grid-connected-system-definition/array-voltage-sizing-according-to-inverter.html). The voltage-only series count uses the available limits and falls back to STC for missing temperature inputs. Current checks distinguish usable operating current from short-circuit ratings as described in [SMA sizing guidance](https://manuals.sma.de/Business-Systeme-PL/en-US/16100253323.html).

Use **Inspect** to open the affected string. **Cold Voc preview** is a temporary calculation. The report does not model irradiance, protection, wiring losses, code-specific safety factors or manufacturer-specific derating. Verify all inputs and design limits independently.


### Single-line Diagram

Open **Single-line Diagram** in the local designer. The live sheet follows connected strings, MPPT allocation and inverter data. Change the source in Electrical Design. In the sheet, drag symbols, modify title fields, add symbols and use **From**, **To** and **Connect** to draw manual connections. Select a line to label its cable or drag a bend after choosing **Add route bend**. Auto-arrange clears manual positions and bends. Manual additions are schematic annotations outside electrical validation.

**Save drawing** updates the working copy. **Save new SLD revision** saves the drawing and a read-only snapshot together in PostgreSQL. Revision numbers follow drawing versions. Reopen a saved drawing, select **Single-line Diagram** and choose one of the last 100 snapshots beside the revision button. Return to **Live drawing** to edit. Export SVG or PNG, or use the browser print dialog to save a PDF. Review long labels and route spacing before sharing a sheet.
