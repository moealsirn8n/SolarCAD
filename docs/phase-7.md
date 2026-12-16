# Automatic layout and optimization

## Compare layouts

1. Open **2D Layout → Auto layout & optimize**. You can also use **Open layout planner** above the design. To plan over unsaved changes to an existing drawing, save those edits first. A new drawing can be previewed before its first save.
2. Configure options A and B independently. Choose a roof face or mounting area created under **Site & dimensions**, all named surfaces, or the whole roof. Set mounting type, spacing in centimetres, orientation and priority. The extra edge setback adds to the configured clearances.
3. **Optimize** tests portrait and landscape separately. **Mixed** also tries filling spaces with the other orientation. Choosing a second catalog revision allows the search to try both module models. A proposal may use just one model.
4. Choose **Generate panel layout**. Switch cards, drag to pan and zoom the preview. The headline count and kWp show additions. The total below the plan includes existing equipment. The usable area is the union of selected surfaces within the roof after setbacks and exclusions, before subtracting equipment and gaps.
5. Choose **Apply A & save** or **Apply B & save**. New panels and structures are added together. Existing modules, IDs, locks and string connections remain intact. New panels are unwired. Move a panel or select the frame to adjust the result. Undo reverses the edit locally. Save the reverted drawing to persist the undo.

**Cancel generation** or closing the preview leaves the drawing unchanged. In manual layout, drag the grid by a preview panel and release to reposition it. **Place panels** commits. Fast stringing still requires confirmation after release.

## Search limits

The search compares three alignments per orientation and module priority. It stops at the displayed candidate budget (up to 36,000 checks per configuration) and respects the 500-panel drawing cap. It uses horizontal and vertical plan footprints. It does not guarantee a global optimum. Pitch and bearing are mounting metadata. East-west rows alternate 90° and 270° azimuth. Terrain, projected shadows, yield and arbitrary rotation are outside this search.

Rectangular area calculations combine overlapping exclusions before subtraction. An approximation marker indicates numerical integration over 256 horizontal slices for slanted edges or curved clearances. Individual panel fit uses geometry checks independently of the area estimate.

## Drawing API

The job path is `/api/v1/drawings/{drawingId}/layout/{jobId}`. Both identifiers are UUIDs. PUT the version and one or two option sets to start. Version zero also needs a drawing. GET the job for status and results. PUT to its `/cancel` or `/apply` subpath. Apply takes a zero-based option number. The job UUID identifies the operation. Repeating the accepted choice returns the saved drawing while that operation remains the latest layout. A stale input version produces a conflict.

Preview jobs are scoped to the account, organization, workspace and drawing. They expire after ten minutes or an API restart. The saved drawing retains the latest accepted configuration, input version, exclusion summary, area, search statistics and added IDs.

## Verification

The baseline 10 × 8 m rectangle uses 50 cm setbacks, 10 cm gaps and 1 × 2 m modules rated at 500 W. Portrait placement yields three rows of eight panels, 12 kWp total and 63 m² usable. The browser regression also exercises overlapping surfaces, locked wiring, cancellation, stale versions, duplicate application, an alternate module, east-west mounting and a drag released outside the canvas.
