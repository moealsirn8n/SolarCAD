# Reports and engineering exports

## Create and inspect a report

1. Save the drawing. Open **Exports** in the designer, **Output → Reports & exports**, or the **Reports & exports** link on the engineering page. **Export revision** opens the selected saved version from Revisions.
2. Check **Source revision** and review status. The middle plan identifies the saved source. **Save latest changes** creates a new revision if the editor has local edits. Exporting leaves unsaved edits out of the file.
3. Choose the report type. For a drawing PDF select layouts, SLD, schedules and calculations. Select a saved **Analysis** study on the same revision to include energy and shade results. The report records the study source. Without a study the cover flags missing production and the production sheets are omitted.
4. Choose landscape A3 or A4, fit or a fixed scale, grid, legend, villa and plot numbers. Optionally add a PNG or JPEG logo up to 200 KB. The project, workspace branding, available attachment references and review status are captured when the job is queued. Geometry and electrical inputs come from the chosen drawing revision.
5. Generate the file. **Export history** shows progress, failures and available actions. Preview PDF pages or images, zoom, then download the file and its manifest. For a scaled plan print at 100% on the specified paper. A scale that would crop the layout produces an error with a suggested alternative.

| Output | Contents |
| --- | --- |
| Drawing set PDF | Physical, MPPT, string sequence, wiring, clean installation and numbering layouts, plus the selected diagram and tables. |
| Engineering report PDF | Design basis, layouts, SLD, preliminary calculations, cable routes, findings, schedules, materials and optional study pages. |
| Client proposal PDF | Branded overview, notes, physical plan and optional production and shading summaries. |
| PNG or SVG | One plan or SLD. PNG is 4,800 pixels wide. Use the PDF for multiple pages and continued notes. |
| DXF | R2010 model space, millimetres, positive Y up. Choose wiring for lead and series layers. CAD dimensions are geometry and text. DWG conversion is pending. |
| Excel | Summary, panel identifiers and sequence, string connections, equipment, materials, routes, findings and optional study data. Positions use millimetres with positive Y down as in the drawing. |
| JSON | Editable `solarcad.design/1` archive, equipment pins, linked file identifiers and hashes, source revision and checksum. |
| Approved handover ZIP | Engineering report, Excel schedules, physical DXF, JSON and a manifest with SHA-256 hashes for the four files. Requires an approved source revision. |

## Import and file handling

Use **Import JSON** from a saved design in the original workspace. Choose a SolarCAD archive under 1 MB and review the module, string, dimension, site feature and attachment counts. The server verifies the checksum, validates associations and checks the original site, equipment and linked files again on apply. Missing references block creation. **Create imported draft** writes a new drawing with a random ID and keeps the original entity IDs inside it. The original drawing, approval and history stay intact.

The JSON carries references to site files and datasheets. It does not embed their contents, transfer accounts or copy review history and study records. Exported plans exclude third-party map imagery. Wiring is schematic. Check the SLD for combiner connections. Verify dimensions in the field, equipment choices, calculations, conductor allowances and material rules independently. Mounting hardware with no verified rule is marked missing. A workspace approval records review status only.

## Operations and local checks

Use the setup commands in the [README](../README.md). The exporter uses the separate `sc_exporter` role and a PostgreSQL queue. `docker compose ps` and `docker compose logs exporter` show service status. Reviewers with drawing read access can inspect existing files. Queuing, managing jobs and importing require drawing write permission. Downloads require a matching signed-in user and workspace, and links expire after at most 60 seconds.

The retention choices are 1, 7, 30 and 90 days. Expiry or deletion removes file content and rendering input. Job metadata remains for traceability. Cancel stops publication. Retry creates a new job from the frozen payload with the original expiry. A worker claims a stale job after 45 seconds and only the current lease can publish it. Three interrupted attempts produce a failed job. The artifact limit is 32 MB.

- `npm test` and `npm run build` check design logic and compilation. `npm run test:foundation -- --browser` runs the disposable database tests and browser suite. Use a disposable environment for browser tests.
- The export contract covers all nine outputs, a later edit, signed content hashes, two roof faces, both combiner modes, a dimension, diagram notes, file references and rejection after a linked file disappears.
- In a reference drawing the DXF roof measured 10,000 × 8,000 mm in two readers. Excel showed 24 modules, 12,000 W and two strings totaling 12 kWp. Raster inspection covered the A3 drawing set, A4 engineering report and client proposal.
- A local recovery check interrupted a 480-module image export during its first attempt. The second attempt produced one verified artifact for the original revision. An expired link returned HTTP 403. These checks used isolated data.
