# SolarCAD workspace, equipment and CAD guide

These changes build on the existing SolarCAD accounts, shared catalog, engineering revisions and CAD ribbon. No connection to SolarWise is required.

[Phase 13F](phase-13fg.md) adds optional wired simulation with battery dispatch and feeder losses. The calculation scope below describes 13D.

## 13C · Workspace

- Open the [dashboard](http://localhost:4180/workspace) to see active projects, sites, drawings and the total DC capacity of designated designs. Each project contributes once. Drafts can appear in the directory without increasing this total.
- In [Projects](http://localhost:4180/projects), use **More filters** for site, client, PV or inverter model, kWp DC and kW AC. A project's designated design takes priority over later drafts. If there is no designation, the directory uses its latest active drawing. Model filters use the primary pair. DC capacity includes additional panel types. Remove an individual filter using its chip.
- Switch between cards and a table. **Load more** increases the number of visible rows. **Export CSV** uses the loaded, filtered rows. The dashboard starts with five projects and the directory starts with 25.
- Use the project switcher and the design shortcut on project pages. The drawing directory also remembers its view. Team search, workspace navigation, billing history, account forms and operator navigation use the updated shell. The CAD workspace retains its dark ribbon.

## 13D · Equipment and engineering

| Goal | Steps |
| --- | --- |
| Maintain shared or private equipment | Use [Admin → Equipment](http://localhost:4180/admin/?tab=Equipment) as a platform operator or the [workspace catalog](http://localhost:4180/catalog) for private records. See [photos and PDF files](phase-13b.md). Publish a revision to update a model. Manufacturer and model comparisons within a category and scope ignore case and repeated spaces. |
| Check the impact of a change | Open **Usage matrix** in Equipment. Search the loaded references by project, drawing, type or model. Select **Include history** for earlier design versions. The matrix loads 200 rows at a time. **Export visible CSV** respects the current view. Each revision link opens that model. |
| Apply the main pair | In a drawing, use **Electrical Design → Engineering → Equipment → Primary module and inverter**. Select both revisions, click **Apply equipment**, review findings and save. This also works on a manual drawing. |
| Link a schedule row | Choose **Combiners**, **Conductors** or **Equipment**. Add a row or open one, choose a revision in **Equipment library**, supply missing project inputs and apply the change. Check **Review & BOM** before saving. Select a row to update or delete it. |
| Customize a rating | Choose **Unlink model** to keep the form values and edit them as manual inputs. Applying a different catalog revision replaces its supplied ratings. Review the values and save the drawing to retain the change. |

The primary pair applies to the drawing's main module type and inverters. Additional module types keep their own revisions. The catalog supports 1–16 MPPT trackers per inverter. If a smaller inverter lacks a connected MPPT or a configured tracker profile, reassign those strings and remove the affected profiles first. Changes in panel size are checked against the layout before application.

The engineering schedule stores a model ID and revision alongside the input values. The server checks linked ratings when saving and importing. Publishing a catalog update leaves saved drawings unchanged. Manual entries have no model link. Model photos and PDFs stay in the catalog. The equipment CSV records file names and the engineering schedule records revision references.

**Calculation scope.** The existing screening methods use the corresponding module, inverter, combiner, conductor and device inputs. Battery energy is nominal. Optimizer and mounting quantities are inventory entries. A discrepancy with drawn mounting frames prompts review. These counts do not simulate battery dispatch, optimizer yield or structural loads. Review the design basis, missing inputs and engineering findings before relying on an export.

## 13E · CAD editing

1. Open a drawing. Use **Ctrl+K** for **Select wired modules**, **Select unassigned modules**, **Toggle directional selection** or **Panel numbering**.
2. Center selection remains the default. In directional mode, drag left to right to select fully enclosed objects or right to left to include crossings. The selection preview shows the box dimensions and count. Grouped panels stay together. The preference is saved in the browser.
3. In **Panel numbering**, set the prefix, start, digits and order. Choose drawing order for stable labels or rows and columns to follow positions. Apply or reset the labels. Panel IDs and string order stay unchanged. The numbering view and exported plan labels use the same sequence.
4. In **Electrical Design**, select a string and choose a pair under **Panel-to-panel cable**. Choose **Edit series cable**. Drag a round grip to offset a segment. Drag a square bend to move it or double-click to remove it. Hold **Alt** on release to bypass the snap step. **Reset series cable** clears that pair's override. Undo restores it.
5. Save and reopen the drawing to review the routes and labels. The existing fast string tool still requires confirmation after release.

## Local checks

Run `npm run build`, `npm run api:generate`, `npm test` and `node scripts/phase2-test.mjs --browser` with the local development prerequisites. The browser tests use a disposable stack. The new coverage includes revision pinning, conflicting ratings, historical references, a four-tracker replacement, numbered cable pairs, grip edits, reset and undo, advanced project filters and CSV downloads.

This guide covers the locally implemented workflows. Visual comparison on additional devices, engineering method acceptance and production rollout remain open.
