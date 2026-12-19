# SolarCAD 15K · Walkthrough and acceptance checks

Only the six sections below are approved for this update. Keep the original phase numbers. The checkboxes track acceptance of the complete item. Existing tools can cover part of an unchecked item.

Preserve current SolarCAD drawings, equipment revisions and editing workflows. Continue using SolarCAD's own implementation. This scope leaves the [private beta and release decisions](roadmap.md#three-launch-stages) unchanged.

For a full test, use a copy of a drawing or create a new test drawing. Use a private equipment model for the datasheet exercise. Publishing from Administration makes equipment available across organizations.

## 15K.1 · SaaS interface and interaction

The implementation is ready for user review. The checklist below tracks acceptance.

- **Dashboard** — Select a month or design status to filter the project table. Select the same month again or use the center of the status chart to clear the chart filter. Capacity counts the designated drawing once per project. Until a drawing is designated, the chart opens on project counts. A selected design does not imply engineering approval.
- **Appearance** — Use the moon or sun in the header. Your browser remembers the choice across workspaces. Before your first choice, the dashboard opens in light mode and CAD opens in dark mode.
- **Panels** — Toggle Explorer and Properties in the compact toolbar. Drag a divider or focus it and use the arrow keys. Compact and Wide under Panel size adjust both panels. On a tablet, opening a panel closes the opposite panel to keep the drawing visible.
- **Editing** — Select a structure to see its capacity, mounting and tilt settings. Right-click a selection or tap its three-dot menu. In 3D, switch to Orbit to see the selection toolbar. In a single-line diagram, select a component or connection to open its actions. Use Escape to dismiss the menu.

- [ ] Use consistent typography, colors, icons and spacing.
- [ ] Redesign the dashboard with interactive charts based on workspace data.
- [ ] Provide light and dark modes.
- [ ] Let users customize and collapse designer panels.
- [ ] Provide selection-aware right-click menus throughout CAD.
- [ ] Show a floating properties toolbar beside selected objects.
- [ ] Improve loading indicators, notifications and error messages.
- [ ] Make the interface usable on tablets, including touch access to contextual actions.

**Review** — Switch themes, inspect a chart, then edit a selected object with either mouse or touch. Check that the toolbar stays visible and the panels leave room for the drawing.

## 15K.2 · Intelligent drawing import

Open **2D Layout → Roof dimensions → Import roof plan** or **Site → Import roof plan**. Review the geometry before applying it. Cancel leaves the drawing unchanged.

- **PDF and scans** — Choose the page. Check the automatic rotation against long straight walls, then verify two independent dimensions. The confidence labels reflect the text source, assumed units and line fit. They are qualitative. The printed dimension list flags differences over 1%. Check individual roof sides separately, especially when the longest dimensions are plot boundaries.
- **Buildings and levels** — After detection, switch among candidate outlines or click **Pick inside**. A PDF or image applies one active footprint per import. Confirm walls, object types and heights in the preview. Symbols, text and proportions provide suggestions. Scans without clear geometry may require manual tracing.
- **DXF and DWG** — Open an ASCII DXF or a compatible DWG. Check the source units and primary roof. Select a closed path and choose how to import it. Additional visible roofs become roof faces. Verify the height of each face. Select a path, then drag it or its corners. Use **Fit path** for detail. Coordinates in the preview use Y increasing downwards.
- **Layers** — Under **Roof and array**, show, hide, lock or fade the plan. **Edit CAD layers** controls each source layer separately. Site objects are independent once created. Locking a source layer protects its linework. Unlock it before replacing the entire plan.
- **Replacement** — Use **Replace background only** after checking scale. For a raster plan, click the upper left of the existing roof bounds and drag the alignment point. For CAD, adjust the offsets in centimetres. Check the existing structures over the new drawing and confirm. The previous underlay is replaced. Roof geometry and equipment remain in place.
- **Import limits** — PDF and image files up to 64 MB, CAD up to 32 MB. CAD imports model space lines, polylines, circles, arcs, common block inserts and labels. Curves are approximated by segments. Unsupported objects are skipped. Export a roof detail if the drawing exceeds 100 layers, 3,000 paths, 16,000 vertices, or the 100 m coordinate limit. Site polygons require 3–60 corners. Drawings support up to 60 site features.
- **Conversion** — The browser runs DXF parsing and LibreDWG conversion in a worker. It saves the converted geometry or calibrated crop with the drawing. The DWG engine is the GPL-3.0 package `@mlightcad/libredwg-web` 0.9.14. Review distribution requirements before release. When upgrading, retest the WebAssembly bindings under the production content security policy with `SOLARCAD_DWG_TEST_FILE` pointing to a DWG fixture.

- [ ] Import DXF geometry as editable objects organized by source layer.
- [ ] Import DWG through a compatible conversion engine.
- [ ] Detect separate buildings and roof levels and let users verify the detected roofs.
- [ ] Automatically straighten rotated drawings and scans.
- [ ] Highlight uncertain measurements for review using recognition confidence.
- [ ] Recognize water tanks, AC units, skylights and staircases.
- [ ] Detect both interior and perimeter walls.
- [ ] Show, hide, lock and adjust the transparency of drawing layers.
- [ ] Replace the drawing background while preserving the existing design.
- [ ] Flag discrepancies between printed dimensions and measurements calculated from geometry.

**Review** — Check a rotated scan and a multilayer CAD plan. Distinguish the roof dimensions from plot dimensions. Correct an uncertain measurement and verify the background alignment against existing structures before confirming replacement.

## 15K.3 · Professional CAD editing

Open **2D Layout → Precision** in the compact toolbar, on **Home** in the full ribbon or through **Ctrl+K**. The precision tools appear in the right inspector.

- **Geometry** — Use **Line** to pick vertices. Enter finishes the path, Backspace removes the last point and Escape cancels. Close a polygon by picking its first point or using **Close outline**. For **Trim** or **Extend**, pick the cutting edge first and then the edge to change. Trim removes the side you click. For **Offset**, enter millimetres and pick a path. Negative values inset a closed outline or offset an open path on its opposite side. The result is a new editable path. For **Fillet**, enter a positive radius in millimetres and click near a connected corner. Arcs use short straight segments. Unlock imported layers before changing them.
- **Snaps** — Choose endpoint, midpoint, intersection or perpendicular. The marker appears within 10 screen pixels. Perpendicular uses the previous point. F3 switches object snap and Alt temporarily bypasses snapping. Dragging an object displays horizontal and vertical travel in millimetres.
- **Blocks** — Select the objects, click **Copy from base**, pick a corner and click the destination. To save a reusable selection, enter a block name, choose **Create block** and pick the base point. **Insert** places an independent copy. Rename and remove saved blocks in this tab. Each insertion creates fresh IDs, preserves attached panels and dimensions internal to the selection and leaves electrical connections on the originals. Use a matching module footprint in the receiving drawing.
- **Dimensions** — Choose **Distance**, **Angle** or **Area**, pick points, then press Enter. Double-click a measurement label or choose it in the inspector. Set a point numerically, pick it again on the plan or set a distance in millimetres. Setting length moves the second endpoint or its attached object. For a fixed distance, snap to corners or midpoints on two different objects and choose **Lock distance**. Unlock it before making a conflicting edit.
- **Spacing & alignment** — Ctrl-click multiple structures. Align rows or columns to a reference edge, or distribute three or more along X or Y. Distribution retains the two outside positions and equalizes the clear gaps. For two neighboring structures use **Lock gap**. Drag either structure to move the pair together. **Unlock gap** restores independent movement.
- **Shortcuts** — Choose a command, then press a letter or number, optionally with Shift. Clear a binding or restore defaults here. Shortcuts and the block library are local to the current user, workspace and browser. Inserted objects, paths and dimensions are saved with the drawing.

The checklist tracks user acceptance.

- [ ] Trim, extend, offset and fillet geometry.
- [ ] Copy from a user-selected base point.
- [ ] Snap to endpoints, midpoints, intersections and perpendiculars.
- [ ] Display temporary dimensions while moving objects.
- [ ] Edit permanent dimensions.
- [ ] Lock exact distances between objects.
- [ ] Align and distribute multiple independent structures.
- [ ] Create and reuse drawing blocks.
- [ ] Customize keyboard shortcuts.

**Review** — Copy a structure using a corner as the base point, distribute it with two others, lock a gap and move the selection. Verify the gap, independent structure identities and undo behavior.

## 15K.6 · Electrical equipment

In **Electrical Design → Boards & combiners**, choose **+ AC board** or **+ DC combiner** and click the plan. Select an existing box from **Placed & scheduled** and use **Place on plan** to position it without creating another box.

- Assign each inverter output to a free board way. Set AC voltage, phase count and power factor in Engineering to check the connected load.
- Assign strings to box inputs. **Separate** uses a distinct port for each output on the same inverter. **Combined** shares one output and one MPPT port. Check the combined current in Engineering.
- Drag the cabinet, enter X and Y in millimetres, or double-click a cable section to insert a draggable bend. Double-click a bend to remove it. Cabinet route lengths measure plan centre lines and exclude risers and installation allowance. Keep the engineering cable sizing length separate.
- Save and reopen the drawing. Check the cabinets in 2D and 3D, then select a source symbol in the live single-line diagram to edit it in Electrical Design. Deleting a cabinet removes its assignments and routes while retaining strings and inverters.

For a string with unavailable cold Voc or hot Vmp, open **Exports → Voltage inputs** on the latest revision. Enter the design cell temperature limits, supply any missing module voltage coefficients in %/°C and record their datasheet source. Review the preview, choose **Apply voltage inputs**, save changes and generate a new export. Existing catalog ratings and previously generated files stay unchanged.

- [ ] AC distribution boards.
- [ ] Combiner boxes.

**Review** — Place, connect and edit both types. Reopen the drawing and compare the equipment identifiers and connections with the single-line diagram.

## 15K.7 · Realistic 3D and simulation

Open a drawing, choose **3D → 3D Studio** and use these four tabs. **← Object properties** returns to editing and clears the section and annual map.

- **Building** — Enter the ground-to-deck height in metres. Older drawings retain their 0.45 m deck until you set a height. Add rectangular roof levels or select roof faces drawn in 2D. Low-edge heights are relative to the main deck. Give each face its own pitch and azimuth. Where faces overlap, the highest surface at the panel centre determines the supporting face.
- **Manufacturer models** in **Building** — Place equipment first, then attach a Z-up binary STL in metres or millimetres. Rotate in 90° increments, replace or remove it. The drawing holds up to six files, about 1 MB combined and 10,000 triangles per file. Matching inverter revisions, combiner boxes and AC boards use the attached visual model. Other cabinets retain their illustrative geometry. Cable endpoints, electrical ratings and shading inputs stay unchanged.
- **Views** — Choose a cardinal elevation or slide an X, Y or Z cut through the model. X and Y follow the plan and Z starts at the main deck. Reverse the cut to inspect the opposite side. In walkthrough mode, drag to look around, use WASD, arrows, the wheel or the screen controls to move and press Esc to exit. Eye height follows roof levels and the camera can pass through objects. Switch the mounting view to inspect rail profiles and enable **DC wiring** to see tray routes.
- **Energy** — Set the location, time zone and weather in **Analysis**. **Annual shade** shows the estimated percentage of unshaded DC energy lost to beam shading. **Panel production** shows estimated kWh DC before string and inverter effects. Select individual modules to inspect the table. The scale covers the entire site. Both maps use the current inputs and the [existing representative-day method](phase-9.md). The separate **Shade map** follows the instant selected on the sun clock. Choose a date and **Play day** to see the path and moving shadows.
- **Present** — Frame the view and download a PNG at up to 3,840 pixels wide. Choose an orbit in the current lighting or a sunrise-to-sunset orbit, set the duration and select **Play tour** or **Save video**. Keep the tab visible. Recording uses the browser's WebM or MP4 encoder at 720p or 1080p.

In **Analysis → Historical weather**, choose a completed year and an assumed cell temperature rise above the monthly mean of daily maximum air temperatures. For a saved drawing, **Load weather** sends coordinates and year to [NASA POWER](https://power.larc.nasa.gov/docs/services/api/temporal/daily/). **Import JSON** processes a daily renewable-energy file locally. The importer checks the coordinates, units and every date before showing 12 monthly rows. Review them and choose **Apply historical weather**. Run a simulation to save the source and inputs with its results.

In a simulation result, open **Reference simulations**. The built-in check uses the independent [pvlib fixture](../tests/reference-yield.py) for an unshaded Dubai module. It checks that one case only. To compare the project, import 12 monthly AC kWh totals in calendar order, identify the source and reviewer, confirm that inputs match, and download the comparison record. The user supplies this independent review. SolarCAD calculates the differences and leaves the relative difference blank when the reference is zero.

- [ ] Model actual building height and multiple roof elevations.
- [ ] Display manufacturer-specific inverter and equipment models where available.
- [ ] Render realistic mounting profiles and cable trays.
- [ ] Show the sun path and animate shadows.
- [ ] Display annual shading heatmaps.
- [ ] Display individual panel production heatmaps.
- [ ] Provide section cuts and elevation views.
- [ ] Provide walkthrough mode.
- [ ] Export high-resolution rendered images.
- [ ] Animate customer presentations.
- [ ] Save a project’s 3D presentation as a playable video.
- [ ] Integrate historical weather data.
- [ ] Compare results against independently verified reference simulations.

**Review** — Check elevations in a section view and in 3D. Compare the two heatmaps for the same design. Play the exported video outside SolarCAD. Record the reference source, matched inputs and differences before claiming independent verification.

## 15K.8 · Smart equipment library

Open **Equipment → New private model**. Platform operators can use **Administration → Equipment → Add equipment** for shared models.

1. Choose the category first. **Hybrid inverter** includes battery voltage and charge and discharge limits. **Non-hybrid inverter** keeps the PV and AC ratings without battery fields. Older unclassified inverters remain usable. You can classify them when publishing a new revision.
2. Attach a manufacturer's PDF under **Datasheet** and choose **Review datasheet**. For a family of products, select the exact model in the dropdown. Compare power, dimensions, ratings and coefficients with its column. Select a source page number beside a value to see where it came from.
3. Choose **Select clear values** or check individual fields. Correct values as needed and check the units. Verify the number of physical string inputs on each MPPT. A missing Vmp coefficient stays blank. Isc and Pmax coefficients describe different quantities.
4. Choose an extracted product image or drag a crop around the product on the page. Use **Apply to form** and check the card image and specifications. This step does not publish the model. Choose **Publish model** for a private record or **Publish equipment** for a shared one.
5. Reopen the record and check its ratings, datasheet and image. Try entering the same manufacturer and model with different capitalization or hyphens. Within the same library and type, the form identifies the existing model. Publish a revision there or restore a deleted model. Private copies of shared models are allowed.
6. Open **Project Equipment** in the designer and filter the inverters by type. Existing drawings retain their selected revisions. Recording hybrid and battery specifications does not enable battery dispatch simulation.

The reader processes the first 40 PDF pages locally in the browser. It reads selectable text and proposes embedded images. Scanned tables require manual entry. Review all suggestions before use, especially uncertain model columns and temperatures. A page reference identifies the original source even if you corrected the value.

Use **Conductor** to record cable manufacturer, material, cross-section, cores, insulation and resistance. Batteries, optimizers, breakers, fuses, isolators and SPDs have separate specification forms. Catalog ratings and scheduled devices still require engineering review.

- [ ] Extract suggested values and a product image from an uploaded manufacturer PDF.
- [ ] Show each suggestion alongside its source page for review and correction before publishing.
- [ ] Support batteries and hybrid inverters.
- [ ] Support optimizers.
- [ ] Support breakers, fuses, isolators and surge protective devices (SPDs).
- [ ] Record cable manufacturers and conductor specifications.
- [ ] Detect duplicate equipment models.

| Datasheet group | Suggestions to review |
| --- | --- |
| Identity and appearance | Manufacturer, model and product image |
| Mechanical | Physical dimensions |
| Electrical | Electrical ratings and temperature coefficients |
| Inverter inputs | MPPT specifications, maximum input currents and number of string inputs |
| Performance and coverage | Efficiency and warranty information |

**Review** — Upload a datasheet covering several models. Select the correct model, verify source pages, correct a suggestion and check for duplicates before publishing. Leave unverified or missing values clearly marked.
