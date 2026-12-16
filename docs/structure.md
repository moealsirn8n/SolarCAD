# SolarCAD repository structure

## Review and proposal

SolarCAD already separates deployable applications from shared packages. Keep npm workspaces, the existing build targets and the two browser entries. The original structure made it difficult to locate related modules inside those applications. The table records the findings and the proposal made before the move.

| Finding in the original tree | Proposed improvement | Constraint |
| --- | --- | --- |
| The editor has 53 files in one directory. CAD gestures, electrical work, reports and rendering sit together. | Keep the editor entry and shared model at the top. Give each workflow a directory for its components, hooks and styles. | Preserve lazy PDF and 3D loading, stylesheets and their load order. |
| The 24 drawing files mix Nest endpoints, storage and calculations. The workspace controller shares a file with module registration. | Separate controllers, persistence and layout search. Keep the domain paths already consumed by the browser. | Keep the same Nest injection tokens, routes, database schema entry and API contract. |
| Customer screens, common authentication and admin imports share the web source root. | Group account, project and workspace screens. Retain cross-application entry points with named exports or small re-exports. | The two HTML entry points still build under a single Vite configuration. |
| The test directory mixes types of tests. Browser specifications cover unrelated areas in a flat list. | Group integration helpers and unit case sets. Keep Playwright files together and index them by workflow in the file guide. | Keep the npm test commands, test names, fixtures, container paths and discovery rules. |
| The original architecture document describes earlier plans. | Keep its history and maintain a separate implementation map with a file-by-file guide. | Leave historical migration files, generated contracts and dependencies intact. |

## Adopted directory layout

```text
apps/
  web/src/
    account/                  sign-in, membership, billing
    projects/                 project, site and equipment screens
    workspace/                drawing directory and status
    editor/
      workspace/              commands, ribbon and panels
      cad/                    canvas, tools, geometry and gestures
      layout/                 arrays, mounting and optimization
      electrical/             inverter, wiring and validation
      sld/                    single-line diagram
      studies/                3D, shade and production
      revisions/              change records, recovery and review
      exports/                preview, file generation and import
  admin/src/                  separate operator interface
  api/src/
    operations/               shared counters, cache and telemetry
    projects/                 project and equipment contracts and routes
    drawings/
      controllers/            HTTP entry points
      persistence/            database reads, writes and edit locks
      layout/                 search and usable area calculations
    identity/   exports/   platform/
  worker/                     Node queue
  exporter/                   Python file renderer
packages/                     compiler settings and shared sample code
tests/
  unit/                       case sets for the existing Vitest entry
  integration/                service scenarios for the foundation runner
  browser/                    Playwright specifications and browser helpers
  performance/                isolated API and Chromium scale tests
scripts/   infrastructure/   docs/
```

## Import and naming conventions

- Use PascalCase for React components, `useX.ts` for hooks without JSX, and descriptive names for functions and styles. Keep consecutive migration numbers and established package names. Name new tests for a capability and use `.spec.ts` for Playwright.
- Keep each feature’s CSS, hooks and helpers beside its UI. Put tests in the appropriate suite under `tests/`. Use relative imports within the owning application. Do not introduce a second implementation just to share a type or function.
- Preserve paths consumed across applications and by the calculation tests. Keep compatibility files limited to exports. Use the feature implementation directly inside its own application.
- Keep the drawing and electrical calculation paths shared by the web and API builds.
- The web app owns both HTML entry points. Admin owns the operator interface. Its access policy belongs to the API. Migrations, worker entry points, generated schema paths and Docker copy targets have independent callers.
- Keep local configuration, backups, generated build output, browser traces and installed dependencies out of source control.

## How to follow an import

The move relocated 77 files. The [file guide](file-guide.md) lists their former paths. Imports inside a moved feature now point directly to its neighbors. The exported symbols still have one implementation. Six existing entry files forward named exports to preserve paths used by another workspace or a test.

| Stable path | Implementation relative to the same directory | Caller |
| --- | --- | --- |
| `apps/web/src/AccountGate.tsx` | `account/AccountGate.tsx` | Admin |
| `apps/web/src/Billing.tsx` | `account/Billing.tsx` | Admin |
| `apps/web/src/editor/wiring.ts` | `electrical/wiring.ts` | Calculation tests |
| `apps/web/src/editor/revisionDiff.ts` | `revisions/revisionDiff.ts` | Revision tests |
| `apps/api/src/catalog.ts` | `projects/catalog.ts` | Web and admin |
| `apps/api/src/project-fields.ts` | `projects/fields.ts` | Web |

The drawing controller now lives in `apps/api/src/drawings/controllers/drawings.ts`. The original `module.ts` registers the same controllers and providers. Request decorators and handler bodies stay together. Routes, database migrations, application entry points, generated files and dependency versions are unchanged.

## Verification and trade-offs

- A trial split of the browser specs changed Playwright discovery order. The account fixture can encounter the registration rate limit and some scenarios set their own timeouts. The final structure keeps the original browser filenames, suite layout, assertions and timeouts.
- Compare `npm test`, `npm run build` and `npm run api:generate` with the baseline. The 18 browser build files, OpenAPI document and generated client types matched the pre-move output byte for byte.
- Exercise the API and browser flows against a disposable database. The existing `npm run test:foundation -- --browser` command covers migration replay, tenant boundaries, reports, subscriptions, browser flows and database availability.
- The browser still imports selected domain sources from the API workspace. A shared package would require its own public API and changes to the build graph. That work is outside this structural change.

See the [file guide](file-guide.md) for individual responsibilities and stable entry points.
