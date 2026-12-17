# SolarCAD designer · 15B.4–15B.6

## Position panels and rows

Select panels on the plan or in 3D. In the row controls, Ctrl toggles rows and Shift selects a range. Open **Move by exact distance** in Properties.

- **Offset** moves by a relative X and Y distance in centimeters.
- **Position** places one of the nine selection anchors at a drawing coordinate. The white dot marks the anchor. X increases to the right and Y down on the plan.
- The preview shows the selection bounds. An amber warning counts panels crossing the usable roof boundary, setback or excluded areas. **Move selection** checks for collisions and commits one edit. Undo restores the previous placement.

An exact move or 3D drag of part of a frame splits its supports. Ordinary plan dragging respects the frame's panel lock. When edge alignment is enabled, rectangular roof setbacks are also snap targets. Custom cable bends follow their moving ends. The drawing keeps the original panel, group, dimension and string references.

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

## Checks

The new cases in `tests/unit/designer-cases.mjs`, `tests/browser/site-edit.spec.ts` and `tests/browser/optimizer.spec.ts` cover precision moves, fixed cable endpoints, occupied lanes, shared frames, sloping surfaces, modifying height, undo and save/reload.
