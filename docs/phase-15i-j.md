# SolarCAD private beta guide

## 15I · First visit

1. Open `/product` on the running SolarCAD site. Switch between Layout and Wiring on the example roof. The drawing and the reference sheets are read-only.
2. Check **Pricing**, **Pilot terms** and **Privacy notice**. The pilot is free, with synthetic projects only. Billing simulations remain available. The notices describe a controlled evaluation and need owner and legal review before external use.
3. In **Team**, a manager can invite a tester using their test email and the minimum role needed. Local development routes messages to a shared Mailpit inbox. Keep the inbox private. Use the newest invitation, register or sign in with the invited address, verify the email and accept. If verification opens a new tab, reopen the invitation in the signed-in tab. Check the active workspace.
4. Open **Resources → Get started** at `/start`. A designer can save a named practice project with a fictional site in one step, then select equipment and open the designer. This consumes a project slot. Archive practice work from the project overview. The full project form remains available. The checklist follows saved project, site, drawing and primary design records. Viewers can follow shared work.
5. Search `/help` for invitations, recovery, equipment, cable routing, review or export help. Contact the inviter privately about account access or sensitive concerns.

### Enrollment control

Keep the development default `SOLARCAD_INVITE_ONLY=0` for a disposable setup that needs a first owner. For a closed pilot, provision the owner first, set `SOLARCAD_INVITE_ONLY=1` and recreate the API service with that setting. Check that `GET /api/v1/auth/enrollment` returns `inviteOnly: true` before admitting testers. Existing accounts still sign in. Registration requires a current invitation matching the email and an authorized sender. Email verification and membership acceptance remain separate. A canceled invitation cannot confer workspace membership. New accounts retain their own organization under the existing registration model.

Use a separate pilot installation with synthetic records and its own mail sink. Never use an existing customer database for a tester cohort. See [15F](phase-15f.md) for recovery and delivery limits.

## 15J · Run a test cycle

Use **Resources → Beta feedback** at `/feedback`. Testers and managers must be in the same workspace. Check the displayed build and open **Test plan and decision criteria**. Use a distinct release build ID per version. The development fallback `local` cannot distinguish builds.

| Workflow | Evidence to capture |
| --- | --- |
| Account access | Verify the email, sign in, recover access and confirm the correct workspace and role. |
| Project setup | Name a practice site, select module and inverter revisions, save and reopen. |
| CAD and wiring | Generate an array, confirm string order, assign MPPT inputs and test cable dragging and undo. |
| 3D and simulation | Change height and row tilt, inspect cable paths and compare a study against the saved inputs. |
| Review and approval | Submit, request changes and check the revised approval history with another role. |
| Reports and exports | Match identifiers, ratings, units and revision numbers with the selected design. |

- Record a passed test or report an issue. Include browser, viewport, steps, expected result and observed result. Use fictional examples. All workspace members can read the results and their history. Keep credentials, personal information and private links out of entries and CSV exports.
- Managers assign issues and set severity. Mark unsafe results, data loss or privacy risks **Critical** and blocked core workflows **High**. Use **Medium** for problems with workarounds and **Low** for minor polish.
- The assigned owner or manager records a fix. The reporter or manager repeats the steps. A failed retest returns to **In progress**. A pass becomes **Verified**. Corrections and withdrawals retain history. Refresh after a concurrent change.
- Use search, status and severity to narrow the list. **Export CSV** exports the matching current entries. Use **History** for previous versions.
- The organization owner can record **Hold** at any point. **Recommend wider testing** requires a pass or verified fix on the current build for all six workflows and no open high or critical issue from any build. New entries, edits or a new build require another review. A recommendation does not change enrollment or authorize release.

## Verification boundary

`npm run test:foundation -- --browser --benchmark` uses an isolated database and local mail sink. It exercises both registration modes, workflow authorization, cross-workspace denial, stale updates, retests, test coverage, decisions, the guided drawing and viewer experience. These are synthetic checks. Start a real pilot with an empty feedback board. Collect tester results and record the owner decision separately. Engineering review, external security assessment, real email delivery, support arrangements and hosting remain separate launch checks.
