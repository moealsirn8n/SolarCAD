# Phase 6 CAD and site walkthrough

## Panels

1. Open **2D Layout**. In **Panel layout**, set grid rows and columns, gaps in centimetres, portrait or landscape, and the positive terminal side. Alternate row polarity reverses the connectors on every second row.
2. Choose **Generate grid** and click the top-left position on the roof. Red cells indicate a conflict. **By area** starts with the selected surface and also accepts a rectangle dragged in either direction. The area tool leaves blocked cells empty. **+ Panel / drag** previews a single panel.
3. Review capacity and count. **Place panels** commits the preview as one undoable edit. Escape cancels. The limit is 500 panels per drawing.
4. **Create structure** starts enabled. Select a structure to extend or trim edges, fill its free area, reflow or turn panels, or select a row. Removing a wired edge requires confirmation. Newly added panels start unwired. Uncheck **Create structure** for independent panel groups.
5. Select modules and use **Flip ±**, **Set portrait** or **Set landscape**. Orientation changes reflow the selection. Check the resulting footprint and validation findings. For sparse layouts, reflow can close gaps.
6. **String by row** previews one string per selected horizontal row from left to right, skipping assigned panels. Confirm explicitly. For custom order use **S**, trace across panels, release, and confirm. Double-click a wired panel with Select to inspect its string.

## Geometry

Set rectangular roof dimensions under **Roof and array**. In **Site & dimensions** set the grid origin and north bearing. Choose a feature type, click corners and finish the polygon. Expand the feature to edit its name, slope, azimuth, height, clearance and vertex coordinates. Select a roof face or mounting area as the panel placement surface. Obstacles, walkways and parapets restrict placement even if their layer is hidden.

Measure two points for distance, three for angle (vertex second), or a polygon for area. Save the dimension. A click near a corner attaches to the roof, feature or module. Alt bypasses snapping. A missing target displays **Broken anchor**. Rectangular dimensions and polygon areas display to 0.01 m and 0.01 m². Surface area assumes one uniform slope per face. Module footprints remain in plan coordinates. Height and bearing are design inputs only.

## Saving and recovery

Drawing saves include validated site geometry, layers, anchors and the last 60 edit summaries. Undo and redo are session controls. Summaries are client-generated and cannot replay individual commands. Workspace audit events remain separate.

Unsaved drawing snapshots use browser local storage keyed by account, workspace and drawing. Unsaved blank and example drawings each share a slot per account and workspace. A newer server version requires saving the recovered draft as a copy. Browser storage can be cleared or unavailable. Use **Save draft** for durable workspace storage. Local recovery does not include unconfirmed placement or wiring previews.
