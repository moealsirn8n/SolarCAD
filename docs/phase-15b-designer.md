# SolarCAD designer · 15B.4–15B.6

## Position panels and rows

Select panels on the plan or in 3D. In the row controls, Ctrl toggles rows and Shift selects a range. Open **Move by exact distance** in Properties.

- **Offset** moves by a relative X and Y distance in centimeters.
- **Position** places one of the nine selection anchors at a drawing coordinate. The white dot marks the anchor. X increases to the right and Y down on the plan.
- The preview shows the selection bounds. An amber warning counts panels crossing the usable roof boundary, setback or excluded areas. **Move selection** checks for collisions and commits one edit. Undo restores the previous placement.

Dragging a locked member in 2D or 3D, or using an exact offset, moves the whole structure. Unlock first to move individual panels. An exact move or 3D drag of part of an unlocked frame splits its supports. When edge alignment is enabled, rectangular roof setbacks are also snap targets. Custom cable bends follow their moving ends. The drawing keeps the original panel, group, dimension and string references.

## Obstacles and walls

1. In **2D Layout**, choose **Obstacle** and drag a rectangle. With the full ribbon use **Site → Box obstacle**. Select an existing obstacle to open its properties. If it is hard to pick, expand its name under **Site & dimensions** and click **Edit dimensions & gaps**.
2. Drag the body to move it or a blue side handle to resize it. For exact dimensions enter **Width**, **Depth** and **Height** in centimeters and choose **Apply dimensions**. X and Y locate the upper left of the plan bounding box. A height of zero makes an existing obstacle flat. New box obstacles start at 100 cm.
3. **Structure gaps** lists clearances in millimeters measured from facing structure edges. Enter a gap and press **Enter**. This moves the obstacle or wall and leaves the frames fixed. **Setback** is extra reserved space for panels.
4. Use **Duplicate** or **Ctrl+D** for a new independent copy. **Ctrl+C** and **Ctrl+V** also work. Drag the copy into place. Press **R** for a clockwise quarter turn or **Shift+R** for the opposite direction. **Rotate by** adds an angle about the center when you apply the dimensions. Width and depth show the aligned plan bounds after rotation.
5. For a single wall, choose **Wall**, set **Thickness** and **Height**, and drag a line horizontally or vertically. For a perimeter, choose inside or outside, check the roof edges and click **Apply roof walls**. For an existing obstacle, click **Make wall** to reuse its outline. Walls are stored as parapets.
6. In **3D**, use **Site object** to pick an obstacle or wall, then edit its properties. To see the shadow, enable **Include obstacles and parapets**, verify **Sun position** and select **Play day**. The gold marker follows the daylight path. If the time zone is missing, select the correct zone for this study. Near Dubai, **Use Asia/Dubai** is a shortcut. Choosing a valid time zone in **3D** or **Analysis** saves it automatically for all drawings at that site when you have edit access. Look for **Time zone saved to site**. Study coordinates and recalled simulation inputs stay separate from the site record. Drawings without a linked site remember the time zone on this browser for your account and workspace.

## Shared cable trays

In **Electrical Design → Edit cable** or **3D → Edit cables**, choose a **DC cable** and a straight **Cable section**. Click **Share cable tray**, check each cable to include, set the width and side height in millimeters and the base elevation above the roof in centimeters. Click **Create tray**.

To route around equipment in either view, click the tray or pick a **Tray section** by number, direction and length.

- Double-click along the tray to split it at the pointer. **Add bend** splits the selected section at its midpoint. The sections stay straight until you drag one. Repeat wherever another turn is needed.
- **Add bypass** creates a rectangular detour in the middle third of the selected section. Drag the middle run to set the depth. Drag the two side runs to adjust the width.
- Pull a horizontal section up or down on the plan, or a vertical section left or right. The connected sections lengthen or shorten, and the cables follow the turns together. Use **Top** in 3D for a direct plan view.
- **Shift-drag** moves the entire tray with its bends. A straight tray also moves as a unit with a regular drag. **Esc** cancels a drag and **Undo** restores the previous route after release.
- **Remove bend** removes the bend after the selected section, or the preceding bend on the last section. Leave enough space for the inner edge of the corner. An invalid edit leaves the last committed route intact.

Use **Update tray** to change membership or dimensions. To reroute a cable independently, uncheck it and update the tray. **Remove tray · keep cables** leaves the cable routes in place.

Each eligible lead or link can use one shared tray with multiple sections. The shared length measures the tray centerline in plan. Individual 3D cable lengths include offsets, elevation changes and terminal drops. The saved approach points and tray bends share the existing limit of 64 points per inverter lead and 32 per panel link. The picker includes leads from mounted panels to inverters and links between different structures. Links within the same structure keep their original routing. The model uses 30 mm spacing between cable centers in the shared section for visibility. Tray width limits in the editor are for display. Verify the installation requirements separately.

## Route a lead beside another cable

1. In **Electrical Design**, choose a string and click **Edit cable**. In **3D**, click **Edit cables**.
2. Select the lead or panel link under **DC cable**, then choose the highlighted **Cable section**. In 3D the cabinet approach stays fixed. The MPPT and port are shown for connected strings.
3. Set **Cable spacing** in centimeters. Under **Route beside**, pick an overlapping parallel section, then choose **Above**, **Below**, **Left** or **Right**. The buttons show the resulting gap. Occupied lanes increase it. **Space parallel** picks the nearest available lane automatically.
4. **Set position** places a section at an exact plan coordinate. You can still drag directly or hold Alt while moving to bypass snapping.

The gap applies to the selected parallel span. Check adjoining bends and crossings separately. Existing electrical validation, string confirmation and MPPT assignment remain available.

## Control structure height

Select a mounted panel, a row or a frame. In **3D**, use **Low-edge height (cm)** at the top of the inspector. Drag for a live preview and release to commit one undoable change. For exact height, type a value and press Enter. A change affects every panel on each selected frame. The type and row angles stay intact. **Reset height** restores the mounting type default.

Height is the minimum vertical distance from a panel's top corners to the supporting surface beneath them. On tilted panels the opposite edge can be substantially higher. The model accepts 5–10,000 cm. The lower limit accommodates the modeled panel body. Existing drawings keep the previous defaults of 15 cm for roof and other standard mounts, 70 cm for ground mounts and 240 cm for carports. A custom height remains in effect until reset.

In **2D Layout**, use **Low-edge height** under **Mounting structure**, then **Apply properties**. The existing Width and Height fields control the frame footprint. The automatic layout planner accepts an optional low-edge height per option. A blank height uses the mount default.

The 3D view menu offers **Solid**, **Transparent**, **Supports only** and **Panels only**. Use **Fit selection** for a close-up. Selected supports are gold. **Mounting geometry** shows the selection's minimum and maximum height and the modeled hardware. Contiguous elevated panels on the same frame can share supports. Rails, clamps, plates, posts and bracing are illustrative. Hardware counts describe the visualization and require separate structural verification. Heights feed the shared site and shading model. Display options have no effect on energy calculations.

Use the matching API and web builds together. The optional `clearanceCm` field is stored in drawing revisions and layout options. Older API builds omit this field on save. No database schema migration is required.

## Structure spacing and alignment

1. In **2D Layout**, choose **Select** and click a frame outline or its name in **Design explorer → Structures**. The frame count shows how many panels belong to it. A panel group is a selection shortcut. A structure owns the mounting settings and panel lock.
2. Read the edge-to-edge dimensions on the drawing. Teal measures the gap to another structure. Gold measures to the roof edge or a parapet. Double-click the number, type millimeters and press **Apply**. You can also focus a number and press Enter.
3. **Properties → Spacing & alignment** also lists distances to the roof or a parapet beyond nearby frames. These measurements follow the horizontal and vertical plan axes, using the outer frame outline. The roof setback is a separate constraint. A blocked edit leaves the layout in place.
4. For example, click Structure 1, then Ctrl-click Structure 2 in the explorer. Choose **Top / Left**, type **600** in **Uniform gap (mm)** and click **Align row**. Structure 1 stays put. Structure 2 moves to match its top edge with a 600 mm gap. Use **Align column** for a vertical stack. You can match centers or the far edges instead. Leave the gap blank to keep the existing positions along the row or column.
5. With a single structure selected, **Align to** lets you choose a fixed reference. **Keep dimensions visible** saves the annotations on the drawing. Turn on the **Dimensions** and **Mounting frames** layers to see them in Select mode. The numbers update with the layout and appear in the visible plan's SVG export. They record measurements, not fixed constraints on future drags.

### Drag spacing in 2D and 3D

In **Select** on the plan or **Orbit** in 3D, drag a locked panel to move its structure. For an unlocked structure, select the entire frame first. Drag empty space to orbit in 3D. Use **Box select** for a new selection.

- Select a structure and pull a gold wall distance or a teal aisle distance. The named structure moves along that plan axis. The other frame or wall stays fixed. Double-click for exact millimeters.
- A dashed blue line shows when matching edges or centers snap onto the same row or column. This works with grid snapping off. Hold **Alt** through release for free movement. **Escape** cancels the preview. **Undo** reverses one completed drag.
- Dimensions measure the frame outline in plan, even in perspective. If a move would violate the roof setback, hit a parapet or overlap another structure, release leaves the original placement intact. Use **Top** for closely spaced labels.

## Continuous and separate mounting structures

- Draw a locked structure around free panels or place panels fully inside its usable outline. They attach automatically when there is one unambiguous locked frame. Panels already mounted elsewhere keep their original structure. For an existing loose row outside the outline, select it and use **Mount on structure** in 2D or **Attach and expand** in 3D.
- Choose one frame or Ctrl-select several and press **One structure**. The selection takes a single slope and replaces the individual tilt settings. **Full tilt** controls the angle. **Front** and **Back** reverse the low edge. **Row tilt** restores independent row behavior. Use **Undo** to recover the previous individual angles.
- **Separate rows** creates independent locked frames for selected rows. **Split selection** extracts just the highlighted panels. To detach panels entirely, choose **Detach selected panels** in 2D. Check the highlighted count before changing a grouped selection.
- In **3D**, select the structure and adjust **Low-edge height (cm)**. On a flat deck with a continuous frame, enter the **Short column** and **Long column** lengths, then **Apply column heights**. This recalculates the shared angle and clearance. Intermediate columns follow the slope. Column lengths run from the roof to the rail and differ from the module edge heights. Use **Transparent** or **Supports only** to inspect them.

Existing drawings keep their saved membership, angles and locks until edited. Use matching web and API versions to save the optional `plane` and `showGaps` settings. The mounting model illustrates geometry and does not certify structural capacity.

## Checks

The new cases in `tests/unit/designer-cases.mjs`, `tests/browser/site-edit.spec.ts` and `tests/browser/optimizer.spec.ts` cover precision moves, fixed cable endpoints, occupied lanes, shared frames, sloping surfaces, modifying height, undo and save/reload.
