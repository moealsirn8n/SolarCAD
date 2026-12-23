# Visual Designer and CAD tools

Open a project drawing or the [local example](http://localhost:4180/). Both Classic and Advanced open with the full ribbon on desktop. Select **Compact ribbon** for a smaller toolbar or **All tools** to bring back the tabs. The browser remembers your choice. Phones start with the compact toolbar. **File** contains saved designs and revision controls. The bottom bar opens the SLD, validation, 3D, analysis, revisions and exports. Press **Ctrl+K** to search commands.

## Contextual ribbon (15B.1)

The compact ribbon keeps selection and navigation close at hand. Selecting modules brings up orientation, tilt and terminal controls. During placement, orientation and flip apply to the preview. In Electrical Design the ribbon prioritizes string and cable tools. **More** lists the remaining commands by task and includes keyboard shortcuts. Escape closes it without clearing the selection. Arrow keys, Home and End move between tools and full ribbon tabs.

On narrow displays, use **File** for additional drawing actions and **All tools** for the full ribbon. The section selector replaces the tab row on phones. The inspector keeps selection totals and the plan offers the string actions.

## Find a tool

| Full ribbon tab | Commands |
| --- | --- |
| Home | Select, move, copy, paste, group, align, distribute, lock or open **Review & fix** |
| Site | Import a plan, draw a roof, edit **Roof levels**, **Raise area** or add **Roof walls** and **Villa wall** in 3D |
| Panels | Place panels, preview an array, fill an area, optimize or choose **Fill roof**, **Fit row** or **Move panels** by level |
| Structures | Draw frames, adjust rows, choose **Mounting presets**, **Match structure** or **Align to edge** |
| Electrical | Plan **Strings & MPPTs** and **Routes & cables**, place AC boards and DC boxes, **Mount equipment** in 3D or open the SLD |
| Annotate | Measure distances, angles and areas, add text or **Edit dimensions** |
| View | Navigate, manage layers, open **Saved 2D views**, **Straighten** the plan, open **3D views**, inspect the **Shade map** or **Compare runs** |
| Output | **Review & fix**, **Compare revisions**, check **Export readiness**, review the **Bill of quantities**, prepare an **Installation set** or print and export |

Select the panels you want to work with before opening a tool. **Site → Raise area** and **Panels → Move panels** use that selection. Check the preview and counts before applying. **View → Straighten** changes the view and keeps the drawing in place.

For a wall-mounted board, choose **Electrical → Mount equipment**, then pick the wall in 3D. **Output → Installation set** selects the sheets for the saved revision so you can review them before generating a file. You can also press **Ctrl+K** in the plan and type a command name.

For an exact move, select modules and open **Move by exact distance** in the 2D inspector. Enter signed offsets in centimetres. Moving part of a frame splits its supports. **Undo** reverses the edit. In **3D** open **Mounting geometry** to inspect the modeled height range. The hardware counts describe schematic geometry only.

## Choose panels and inverters

In **2D Layout** or **Electrical Design**, open **Design explorer → Project Equipment** above **Panel layout**. Choose **Change** beside the PV module or inverter. You can also press **Ctrl+K** and search for **Project Equipment**.

Search by model, manufacturer or rating. Filter by manufacturer, power, library or inverter MPPT count. Check **Earlier revisions** to find older models. If you add a model through **Equipment library**, choose **Refresh** when you return.

Select a model and click **Apply equipment**, then save with **Ctrl+S**. You can change just the module, just the inverter, or both at once. For a panel-only change, leave the inverter tab on **Current**. The existing inverter, input configuration and wiring stay in place even if there is no inverter in the library. **Keep current panel** or **Keep current inverter** cancels just that selection before applying.

When you select a different panel, the preview compares portrait and landscape grids on the current roof or mounting area. The estimate uses the displayed gaps, setbacks, obstacles, inverters and individually assigned modules. It compares two regular grids, so a custom or mixed layout may fit a different number.

**Auto-arrange panels** turns on if the replacement panels would overlap or no longer fit their positions. You can also turn it on to repack a layout. The preview shows the proposed placement before you apply it. If the current roof is too small, check **Expand roof to …** to accept the proposed dimensions. SolarCAD keeps panel IDs, string order and individual model assignments. Locked panels must be unlocked to move them. Arrays spanning multiple mounting areas or sharing frames with individually assigned models may require separate adjustments. **Undo** restores the previous equipment, layout and roof together.

## Fit the roof to a grid

Choose **Panel array** or **Generate grid**, set the rows, columns, orientation and gaps, and leave **Auto-expand roof** checked. For a whole rectangular roof, SolarCAD extends the right or bottom edge as needed and shows the previous outline with a dashed line. Use **Apply array** or **Place panels** to commit the roof and panels together. Escape cancels placement. Uncheck **Auto-expand roof** for a fixed surveyed roof. Custom polygons, individual faces, mounting areas and area fills keep their boundaries.

For example, six landscape 1134 × 2382 mm panels in one column need 6804 mm for the panels, 500 mm for five gaps of 100 mm, and 1000 mm for two setbacks of 500 mm. A 3650 × 5650 mm roof grows to **3650 × 8304 mm**. At 650 W each, the six panels total **3.90 kWp**.

## Resize the roof

Choose **2D Layout → Select**. Drag a blue corner or an edge on the roof, then release to apply once. Use Escape to cancel or hold Alt to bypass snap. Rectangular sides stay perpendicular. On custom polygons a corner moves a single vertex, and an edge moves along its normal. Double-click the horizontal or vertical measurement to enter an exact overall dimension in **mm** and press Enter.

For centimetres, click **Roof dimensions** beside **Main roof** in Design explorer. Enter **Roof width** and **Roof height** in centimetres under **Properties → Roof and array**. Press Enter or leave the field to apply. Width runs left to right and height runs top to bottom on the plan. For a 10 m × 8 m roof use 1000 × 800. A custom boundary scales around the top left of its bounding box. Modules, structures and site features stay at their existing coordinates. Check clearances after resizing. Use Undo to restore the previous outline.

## Place modules and adjust rows

1. Choose **Panel array** and enter rows and columns, or choose **Fill area** and drag a rectangle. Use **Orientation** and **Flip ±** to adjust the preview. Existing equipment stays in place.
2. Move the grid into a free area and check the module count and kWp. Apply the layout in **Properties**, or press **Escape** to discard the preview. With a placed selection the same toolbar buttons act on the selected modules.
3. Select a panel or structure and choose **Tilt** in the toolbar. In 3D, use **Tilt** to focus on the selected row in the inspector. In **Row tilt**, set each angle from 0° to 90°. Each row can face forward or backward. For a 15° frame, **Alternate rows** gives 15° in the frame direction, 15° facing 180° away, then 15° in the frame direction. **Reset rows** restores the shared slope and facing.
4. Rows are grouped from top to bottom on the plan within the current structure. In 3D, free modules on the same roof surface are grouped together. Overrides travel with the modules when they move. Reapply the alternating pattern after rearranging rows. The 3D scene, shading and energy model use the effective angles. Changing tilt leaves string order and terminal polarity intact.

## Inspect in 3D

Use **Box select** and drag over the centres of the desired panels. Release to select. Ctrl-drag adds a second area in either Orbit or Box select. Ctrl-click a panel to toggle it. The angle field above the inspector applies to the selected panels only. **Reverse selected** flips their facing independently. Click a row name to select the whole row. Ctrl-click adds or removes rows, and Shift-click selects a range within the current structure or roof surface.

Choose **Group panels** to save the selected modules together across rows or structures. Rename the group in Properties. Click one member or use **Panel groups** to recall the group. To combine groups, choose the first in **Panel groups**, choose another under **Add to selection**, and click **Merge groups**. Ctrl-clicking a member also adds or removes that group. **Ungroup panels** leaves the current tilt, frames and string assignments intact.

In 2D Layout or 3D, select the group and choose **Tilt**. The shared field shows the current angle, or **Mixed** for different angles. Enter degrees and click **Front** for each panel’s frame or roof direction, or **Back** for the opposite direction. **Apply tilt** changes the angle and keeps the current facing of each panel. **Flip** reverses each facing. The row controls below still edit individual rows. At 0° both directions are flat.

In **Orbit** or **Box select**, drag a selected panel to move the selection in the roof plan. Supports and wiring follow the preview. Release to commit one undoable edit, or press Escape to cancel. **Select whole frame** includes all modules on the selected structures. A complete frame moves intact. Moving just part creates a separate matching frame for the moving panels and refits the original frame around the stationary ones. Check the frame dimensions and clearances after a split. Position locks and new panel overlaps prevent the move.

Hold the mouse wheel and drag to pan, then release to stop. Scroll to zoom around the pointer. In **Orbit**, drag empty space to rotate the view. **Fit site** restores the framing. **DC wiring** displays colour-coded panel links and inverter leads. Obscured cables show through the array. Use **All strings** to isolate one circuit. The last approach to each inverter socket is separated in the 3D display. Routes follow the drawing and terminate at schematic cabinet sockets. The display layer does not affect shade, energy or engineering lengths.

## Wire and edit

- **P** starts brush selection. Shift adds and Ctrl removes. Review a selection in wiring order or use **S** for fast stringing. Drag across free panels and release to review the sequence. **Enter** confirms, **Backspace** removes the last module and **Escape** cancels.
- In **Equipment**, create or revise an inverter. Set **MPPT trackers** and **String inputs per MPPT** from its datasheet. These fields apply to both private and shared models. For two trackers with two inputs on the first and one on the second, enter 2 and 1. Existing drawings keep their revision and older per-device assignments. To adopt a revision open **Electrical → Engineering & BOM → Equipment → Primary module and inverter**. Select the revisions and choose **Apply equipment**. Reassign strings first if a port is going away.
- On the **Inverter** card, P1 and P2 on MPPT 1 are distinct inputs of that tracker. Click a free input or drag a string from the explorer. Check the combined tracker currents in **Validation**.
- Choose **Edit cable** and a string. **Show cables** isolates the positive lead, negative lead or panel links. Drag any section to slide it. Use the positive or negative arrows under **Move longest section** to separate overlapping leads. Up and down shift the longest horizontal section. Left and right shift the longest vertical section. The step defaults to 10 cm. Use **Square positive bends** or **Square negative bends** to straighten a diagonal route. A square moves a corner. **Add bend** or Alt-drag inserts a corner. Double-click a square to remove a bend. Reset the displayed route or undo an edit. Dragging either end section keeps its terminal connected.
- The compact inverter is a schematic symbol. Its status dots and automatic approach lines use the card layout. The full ribbon and engineering sheets retain the original physical terminal representation. Saved intermediate bends belong to the drawing. **Export SVG** captures the current plan view. Use **Exports** for revision-based engineering deliverables.

## Align cables

In **3D → Edit cables**, click a visible cable. For overlapping wires choose a string and polarity under **DC cable**. This turns on **Only pick this cable** until you uncheck it or choose another cable. In **Electrical Design → Edit cable**, click a wire, including a dimmed string, or use **Selected string** and **Show cables** to isolate the positive or negative lead.

In either view use **Cable section** to highlight a specific section. Set **Cable spacing (cm)** and drag next to another run. A dashed guide shows the proposed X or Y position and spacing. The default is 10 cm between centerlines. The browser remembers your setting for future snaps. Release to commit. To change the spacing of your last snap, enter the new distance and click **Apply to** for the indicated string before making another edit. Other routes stay in place. To override snapping, enter a specific X or Y value and click **Set position**. Use **Undo** to reverse an edit.

Hold **Alt** during the drag to bypass alignment. In 2D, pressing Alt before grabbing the line still inserts a bend. Use **All strings** in 3D to see all nearby routes. The final short connection at the cabinet automatically adapts to the 3D socket layout.

**Space parallel** moves the selected section alongside a parallel run when their spans overlap. The control uses your current spacing and skips occupied lanes. The displayed plan length is the projected path. Check transitions and bends separately.

## Projects and alternatives

- Open a project overview and choose **Duplicate project**. Check the sites, plans and individual designs to include. A selected client remains linked. The new project starts as a draft with a separate history.
- In **Design alternatives**, choose **Create alternative** beside the source drawing. Give it a distinct name and edit it independently. Select two to four drawings for comparison. The first one you check is the baseline. Only runs for the current revision appear. Verify assumptions if the weather or simulation settings differ.
- Choose **Set as project design** to use a drawing for portfolio totals. Archive or restore drawings through **File → Manage**.
- Stars in the project and equipment lists are personal to the account and workspace in this browser. Compare up to four active models of the same type. **Only show differences** filters the comparison rows.

## Module data

Use the manufacturer's maximum system voltage in volts DC. Keep the single-module **Voc** and **Vmp** in their own fields. The optional **Isc** temperature coefficient is stored with the model for reference. When a Vmp temperature coefficient is unavailable, leave it empty. Temperature-adjusted Vmp checks remain incomplete. Validation marks missing inputs and labels preliminary ranges. Inspect a string-specific finding to locate the associated array and inverter.

## Verification

The [site editing scenarios](../tests/browser/site-edit.spec.ts) exercise group moves, split supports, fixed endpoints, axis alignment and drag cancellation. The [compact browser scenarios](../tests/browser/compact.spec.ts) cover placement, selection, pan, undo, pointer release, cable editing, MPPT allocation, row adjustments, SVG and save/reload. The [solar model tests](../tests/unit/solar-cases.mjs) check module corner heights and opposing normals. Existing full-ribbon tests exercise the earlier controls. Check the interface with representative project drawings during private testing.
