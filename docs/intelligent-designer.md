# Release 3 · Intelligent Designer

Both workspaces use the original ribbon. In the compact view, select **All tools** to see the full ribbon.

- [Compare shaded layouts](http://127.0.0.1:4194/help#compare-shade) shows site setup, placement, shade, wiring and annual comparisons with a screenshot at each step.
- [Route DC leads around obstacles](http://127.0.0.1:4194/help#cable-detours) shows circuit selection, planning buffers, detours and review.

## Panel layouts

Check coordinates, local time zone and weather in **Analysis**. Model roof levels, setbacks, obstructions, walkways and service exclusions first. Only drawn constraints are considered. The program cannot infer service access or obstruction heights from the background image.

Open **Panels → Optimize** and choose the area. Set **New panel limit** for a fixed budget or leave it blank to fill available space. **Compare shade** copies the selected settings into two previews. A prioritizes panel count. B compares portrait and landscape grids or retains mixed orientation if selected. It looks for a higher net gain in unshaded incident light across existing and proposed modules. For separate configurations, edit A and B independently and choose **Generate panel layout**. Only **Apply & save** adds modules and their frames. The server checks the saved version before applying. Undo and save to reverse it.

### Reading the comparison

| Display | Meaning |
| --- | --- |
| Shade on new panels | Estimated geometric obstruction of direct light, weighted by rated DC power and incidence angle. The editable 25% starting filter applies per proposed panel in shade-aware mode. |
| Existing shade | Existing modules before and after the proposed additions. No existing panel moves. |
| Average distance | Mean straight-line plan distance from new modules to their nearest modeled inverter. |
| Preview wiring fit | Draft assignment to the current equipment using the string planner. The count includes existing connections. Metres cover both modeled DC leads, including vertical runs, before slack. Jumpers and downstream board feeds are excluded. |
| Connected kWh/year | Preliminary AC estimate for draft connected strings under the same weather, with series sensitivity, per-inverter and plant clipping. All modules still cast shadows. Cable losses, batteries and load dispatch are excluded. Missing ratings can make the comparison provisional. Resolve limit findings before comparing connected energy. Optimizer wiring requires manual review. |
| Preferred | Higher rounded connected kWh/year, then shorter modeled DC leads for equal energy. Missing estimates, empty connections and unresolved ties receive no preference. |
| Compare annual yield | Preliminary potential of **all** installed and proposed panels with the same monthly weather, modeled shade and shared AC limit. This includes panels without a string. |

Shade screening samples 9 am, noon and 3 pm local time on the 21st of March, June, September and December, omitting positions below the horizon. Each module uses nine geometric rays per sample. Dashed outlines show positions filtered for shade or lack of direct light. Removing shaded or surplus positions triggers a second shadow calculation. The screen is separate from annual estimates, which use hourly samples on twelve representative days. Review the actual weather source and equipment ratings before relying on a comparison.

The search tests a bounded set of offsets and orientation passes. Geometry checks have a complexity-dependent budget up to 36,000. Shade-aware search stops after a completed pattern takes the candidate and existing module count across patterns to 30,000. A limit message means only the tested patterns were compared. The drawing limits remain 5,000 modules and 500 structures. Large previews group SVG paths, wiring comparisons run in a worker, and flat scenes with no higher casters skip unnecessary shadow projection.

## Cable comparisons

Use **Electrical → Routes & cables**. The current drawing is the initial selection. Compare the checked circuits, review route checks and the plan, then confirm the draft before applying. Undo reverses the batch. Previously drawn lead bends require **Replace manual lead bends**. Shared tray members and combiner branches are excluded from automatic detours.

**Avoid obstacles** searches orthogonal paths around the plan bounding boxes of obstacles, walkways and exclusions. Boxes include their individual margins plus an editable 10 cm starting buffer. Both the buffer and the shade filter are planning preferences. Use the values required for the project. Where both terminals lie in the main roof outline, proposed detour segments must stay inside it, including at concave returns. Review external equipment approaches separately.

The path search uses a bounded grid of up to 10,000 nodes per lead and a shared work budget. A blocked endpoint or exhausted search leaves that lead in place with a warning. The comparison checks plan envelopes and modeled 3D obstacle intersections separately. A clear preview still needs review for wall entries, physical clearances, bends and support details.

## Regression coverage

Run `npm test` for the baseline, electrical reliability, path and intelligent designer tests. The browser suites `intelligent.spec.ts` and `scan-import.spec.ts` exercise both ribbon workflows. The latter uses local villa drawings when the fixture directory is provided. It checks the original 17 + 37 arrangement, previews six hypothetical additions, then closes the preview and verifies the 54-module installation set. A separate synthetic three-tracker case exercises routing. Private drawings and actual project records are excluded from the repository.
