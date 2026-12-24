# Release 5 · Professional documentation

The **Output** ribbon makes a review package from a single saved drawing version. This works in Classic and Advanced. The example below uses a training drawing. The same five steps appear in Help under **Reports & reviews**.

## 1. Open the package

Save your drawing, open **2D Layout** in Classic or Advanced and choose **Output → Review package**.

![Open the package](../apps/web/public/learn/issue-1.png)

## 2. Check the source revision

Confirm the revision on the left. Review changes, warnings and open comments. Choose **Design review** or **Inspection preparation**. Add a document number and preparer if needed.

![Check the source revision](../apps/web/public/learn/issue-2.png)

## 3. Record references

Open **Evidence references**. Enter document numbers and revisions for applicable items. Leave unknowns blank. Reuse references only after checking them against this revision.

![Record references](../apps/web/public/learn/issue-3.png)

## 4. Choose files and generate

Under **Include source files**, tick only the plans or equipment files you intend to share. A written reference alone attaches nothing. Keep **Fit to sheet** for automatic scaling and select **Generate ZIP**.

![Choose files and generate](../apps/web/public/learn/issue-4.png)

## 5. Download and check

Choose **Download** in Export history. Extract the ZIP and open **00 Read first.pdf**. Follow the circuit numbers from **02 Single-line.pdf** into the calculations and Excel schedules. Resolve outstanding items before issue.

![Download and check](../apps/web/public/learn/issue-5.png)

## Check the deliverables

| File | What to verify |
| --- | --- |
| 00 Read first.pdf | Check the version, reference, circuit completion, warnings, limits, unverified items and open comments. Compare the section changes with the preceding saved version. Review the evidence register. |
| 01 Installation.pdf | Check the main roof and each additional level against the module count. Confirm mounting elevations where available, routing and panel numbering. Verify printed scale at 100%. |
| 02 Single-line.pdf | The first view preserves the saved diagram and notes. Follow the numbered DC and AC segments on the automatic circuit sheets. Open inputs and incomplete output paths are marked. Manually drawn symbols alone do not establish an electrical connection. |
| 03 Calculations.pdf | Review assumptions, string voltages, MPPT margins, segment checks, path budgets, device and board checks, findings, equipment and material quantities. A negative margin means the applicable limit has been exceeded. Missing inputs need independent verification. |
| 04 Schedules.xlsx | Compare the roof counts and equipment revisions, cable checks, path totals and evidence against the PDFs. The workbook retains numeric results at full precision. Segment identifiers apply within this export. |
| 05 Layout.dxf | Inspect the physical plan in model space in millimetres. Third-party imagery is excluded. |
| Manifest.json | Compare file SHA-256 values against the extracted files. This checks file contents against the manifest. Keep a trusted copy of the package for your review record. |
| Evidence folder | Only selected original files are copied. Check filenames against the register and inspect every attachment before sharing. |

For one drawing or table, use **Output → Reports & exports → Drawing set**. Select **Circuit sheets** for the automatic details or **Installation checks** for the supporting tables. The engineering report also includes both. **Installation set** remains the shorter field set.

## Interpretation and traceability

- The saved version supplies geometry, equipment pins, connections and engineering results. Unsaved changes are excluded. Choose a saved study from that version to include production and shade. Check whether the study models connected production or preliminary potential.
- Project contact and site information, organization branding, open comment counts, workflow status and available files reflect the workspace at generation. Verify their relevance when exporting older versions. Section changes identify edited areas, not approvals. Use **Compare revisions** to inspect the design.
- A reference records a document number or explanation. It cannot prove the document is valid. A previous successful package for the same version can supply reusable references while it remains in export history. Check them again and explicitly choose the files to include.
- Files must belong to the drawing's site or a pinned equipment revision. Selection is limited to ten files. The existing 12 MB source limit includes all encoded data. If the request is too large, reduce attachments or record external references. A queued package keeps copies of the selected contents, subject to export deletion and retention. Downloaded copies remain with their recipients.
- Quantities separate counted equipment, entered values, calculated lengths and model estimates. Check lengths against field routing and allowances. Board components are shown separately to avoid counting a device twice. Missing values do not mean zero.
- This package is for design review and inspection preparation. It does not submit forms, validate signatures, grant approval or replace site checks. Check the project-specific forms, drawings, permissions and applicable requirements with the authority. For Dubai, see [DEWA connection guidelines, section 3.2.2](https://www.dewa.gov.ae/-/media/Files/Consultants-and-Contractors/2-4-1-Shams-Dubai/DRRG_Connection-guidelines_MAR252024.ashx#page=19). **Approved handover** is a separate workflow that requires an approved version and no outstanding electrical limits.

## Regression checks

Run `npm test`. With the isolated browser stack configured, run `npx playwright test tests/browser/issue-set.spec.ts`. For the private villa tests set `SOLARCAD_VILLA_DIR` to the local folder holding the plans and run `npx playwright test tests/browser/scan-import.spec.ts`. Use a disposable workspace and keep the private reference files and outputs outside source control.

The two-level test checks 17 and 37 modules at 650 W each, or 11.05 and 24.05 kWp. Its synthetic three-phase example has three consecutive runs of 10, 20 and 30 m. At unity power factor the expected change is √3 × 50 × 0.96 × 0.060 = 4.988 V, or 1.247% of 400 V. This deliberately exceeds the 1% performance target. These training values do not specify the villa's actual inverter, optimizer wiring or cable installation.
