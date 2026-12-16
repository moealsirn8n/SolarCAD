# Phase 4 · Projects and equipment

## Local walkthrough

1. Sign in and choose the intended workspace. Open [Projects](http://localhost:4180/projects) and choose **+ New project**. Use the generated reference or enter a unique one. Edit or archive the record from its overview. Filter by **ARCHIVED** to find a project and restore it. Archiving hides the record from the active list and blocks new sites and drawings. Existing drawings remain accessible.
2. Add one location per site. Supply an address, a latitude and longitude pair, or both. Zero is a valid coordinate. Addresses are not geocoded. Map views request street tiles from OpenStreetMap for the visible area. Opening the external map link shares the selected coordinates. Manual plan storage works offline from map services.
3. In the [equipment library](http://localhost:4180/catalog), create private module and inverter models using verified manufacturer values. Global records are synthetic test examples. Open a private model to add a datasheet, publish a revision or compare two revisions. Each inverter has one or two identical MPPT trackers with one input each.
4. Return to a location, select equipment and choose **Open designer**. This saves version 1. Use **Single-line Diagram** and **Save new SLD revision**, then follow **Location** to reopen the design and its revision selector. The optional sample layout uses 1000 × 2000 mm modules.
5. Module dimensions control layout geometry. Electrical values feed sizing. Every design uses one module and one inverter profile. Editing ratings manually removes the catalog pins and retains the physical footprint. Publishing a new revision leaves previous drawings unchanged.

## Scope and limits

Projects, locations and plans belong to the active workspace. Private models and their datasheets belong to the organization. Workspace writers can publish organization revisions. Viewers have read access. PUT requests require write access. Project and location edits require the current version. RLS and composite foreign keys constrain ownership. Existing drawings stay in their original workspaces without site assignment.

Local files use PostgreSQL storage with a 720 KB limit per PDF, PNG or JPEG. Downloads require a signed one-minute link and the same actor, organization and active workspace. File signature checks are basic format checks. Use trusted local test files only. Production object storage, malware scanning, large plans, georeferenced overlays, licensed satellite imagery, multiple sites per drawing, additional tracker configurations and a verified manufacturer catalog remain future work.

## Verification

On 15 December 2026 the TypeScript and web builds passed. All 22 browser tests passed, including a 1134 mm module that kept its width after a 1200 mm revision was published. The isolated integration run verified file checksums, rejected invalid files and cross-organization access, and confirmed that a simulated storage error left no file record. The local migration preserved the checksums of 85 drawings and six SLD revisions. No existing drawing received a site assignment.

Use `npm run api:generate`, `npm run build` and `npm run test:foundation -- --browser` with Docker available. The test harness creates a disposable Compose project. It exercises migrations, memberships, cross-tenant reads and writes, checksum verification, malformed files, storage failure, catalog comparison and the drawing-to-SLD workflow. The local low-disk run uses prebuilt images with compiled output mounted into the disposable services.
