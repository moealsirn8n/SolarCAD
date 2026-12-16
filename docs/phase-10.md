# Revisions, collaboration and inverter controls

## Work with the inverter

Select the cabinet on the plan or choose **INV-1** in the explorer. The inspector lists the inverter model, rated AC power, connected DC power, DC/AC ratio and configured inputs. Open a string or choose **Select MPPT 1 panels** to select its modules. **Configure inverter inputs** opens the engineering desk.

In **Electrical Design**, each row represents one physical PV input. M1.2 means tracker 1, input 2. The counter in the header counts occupied inputs. The row shows FREE or the connected string number. Select a string and click the free row, drag the string onto the row or drag its end to the matching socket. Select an occupied row to inspect its string. Use **Inverter input → Unconnected** to disconnect it. Manual cable bends remain editable. Dense layouts may still need manual routing.

Cabinets in 2D and 3D are illustrative. The DC/AC bar indicates the connected nameplate ratio and fills at 1.0. Use the numerical ratio and engineering checks for review. Cabinet shape and size are independent of the manufacturer's enclosure dimensions. Cabinet geometry does not participate in the beam shading model.

## Review a drawing

1. Save a drawing and open **Revisions** beside Manage, in the bottom tab bar, or through Project Engineering. Its stable route is `/designs/{id}/revisions`.
2. Select a saved version on the left. Give it a label or mark it as a workspace template. **Alternatives** copies the selected revision or a template to a newly identified design at the current location. Copies keep the source geometry and equipment. Verify that the roof and pinned components suit the new location. Use Manage to archive and restore drawings.
3. **Compare** shows two plans and lists changes from the baseline to the selected revision. It compares objects by ID, including positions, mounting, strings, catalog pins and ratings. Other active designs at the same site can serve as the baseline. Removing and recreating an object gives it a different ID.
4. **Submit for review** records the version and optional instructions. Reviewers can comment, edit and delete their own comments, resolve or reopen comments, request changes with a note, or approve after open comments are resolved. A request for changes allows resubmission. Approval records a workspace decision and does not certify engineering compliance. Review the engineering findings separately.
5. **Restore as new draft** creates the next version from an earlier snapshot after confirmation. The previous head, approvals, diagram revisions, simulation results and published views are retained. Save a new SLD revision to add a restored draft to the separate diagram history.

The migration retains the latest drawing and any distinct earlier SLD snapshots. It cannot reconstruct previously overwritten drafts. The activity panel shows up to 250 recent events. The saved design payload is immutable. A label and the workspace template flag are editable metadata.

## Permissions and editing

Owners and managers with edit access can approve. Assign **Reviewer** in Team for review-only access. Existing custom roles are preserved. If the Reviewer name is already used, look for **Design reviewer**. Designers can submit and discuss revisions and share approved versions. Viewers have read-only access. Review actions use signed-in workspace sessions.

The editor requests a lock when editing a saved drawing. **Lock for editing** keeps a reservation across saves. A lock has a 90-second lifetime with 30-second renewal. Closing a tab attempts to release it. Other tabs check the lock and saved version every eight seconds. Comments and review history refresh every 15 seconds and have a manual refresh button. There is no live merging of simultaneous edits.

Drawing writes, planner applications, archive changes and restorations serialize against the drawing row. An active reservation requires its lock token and owner. Expired or superseded tokens cannot save. A client without a reservation can perform an atomic version-checked save when the drawing is free. Keep conflicting work with **Save a copy**, or discard local changes and open the saved version. Unsaved changes do not appear in reviews.

## Present and share

**Present** shows a full-screen preview. **Share** creates an expiring link to an approved version, including a reduced roof plan, its label and name, and capacity totals. Review these before sharing. Anyone with the link can open the presentation. Internal discussion, account details, electrical settings and later edits are excluded. The URL token appears once and is sent in a POST body. Only its digest is retained. Revoking a link or archiving the design blocks future requests. Previously loaded pages and captured copies cannot be recalled.

Localhost links work only on the host computer. External client access requires deployment at a reachable address. This phase does not publish the local installation.

## Verification

`npm test` includes object, row, port and catalog comparison coverage. The disposable foundation run checks tenant isolation, role boundaries, lease expiry and transfer, stale writers, approval state per revision, expired links and restoration. Browser tests cover comments, comparison, duplication from a template, guest views, revocation, multi-port assignment and review history.
