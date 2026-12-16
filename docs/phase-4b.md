# SolarCAD project management

## Local walkthrough

1. Sign in at [Workspace](http://localhost:4180/workspace). The dashboard shows workspace totals, recent projects and drawings. The sidebar collapses on desktop and opens from the menu button on mobile.
2. Open [Projects](http://localhost:4180/projects) and select **+ New project**. Choose an automatic or manual reference, create or select a client, choose the application and system type, and optionally enter the first site and planning dates. Project, client and initial site creation share one transaction.
3. Filter the directory by status, application or system. Search includes reference, project name and client name. **Table** and **Cards** remember the last selection in this browser.
4. Open a project. **Overview** provides quick actions, a summary of the latest drawing, project details and status controls. Start a draft, put it on hold with a reason, resume it or close it. **History** lists changes recorded since migration. **Archive project** keeps stored records. Use the directory's **ARCHIVED** filter to restore projects.
5. Under **Sites**, open a site to inspect plans or create drawings. Paste decimal coordinates or extract them locally from a full Google Maps URL. The street map automatically requests tiles for the visible area from OpenStreetMap. The coordinate grid and manual entry work without tiles. Shortened URLs are not resolved. Sites with drawings or plans cannot be deleted.
6. **Visual Designer** lists drawings across sites and lets writers choose a site and equipment. Open a drawing to continue in the existing full-screen designer. **Project Library** groups uploaded plans by site.
7. Managers with write access can assign workspace members to project roles under **Team**. These are responsibility labels. Access still follows workspace membership and permissions.

## Boundaries

SolarCAD uses its own React components, browser preferences, APIs and database. No SolarWise service, runtime dependency or customer data is required. The directory, creation drawer and project navigation were compared with a read-only reference render at 1280 × 720 using synthetic records. SolarCAD keeps its branding, routes and supported modules. The existing dashboard and technical summaries use SolarCAD data. The existing Phase 4 client labels remain available on older records.

Automatic references use a PV prefix and a short project identifier. Configurable company numbering, workflow templates, work scheduling, field execution, procurement, commissioning, approval gates and report generation are outside this implementation. Closing a project records its status without evaluating engineering approval gates. The directory currently filters workspace records in the browser.

## Verification

Use `npm run build` and `npm run test:foundation -- --browser` with Docker available. Local testing used prebuilt container images, freshly compiled SolarCAD code and an isolated database. The browser suite covers the project drawer, linked client, status history, team assignment, table and card preferences, mobile navigation, site editing, drawing persistence and SLD history. Integration checks include cross-workspace access, transactional rollback, removal of unused sites and retention of sites with files.
