# Design review and administration · 15B.10–15B.12

## Review a saved design

1. Save a drawing. Open **Revisions** in the designer or **Reviews** in the workspace. Search by project or drawing, filter the queue and open the version you want. The queue includes current drafts and earlier revisions with review work. Each link opens the version on its label.
2. Check the editor shown before making changes. Editors can reserve and release a drawing. A reservation expires if the editor stops renewing it. Saving edits creates a new version.
3. Select **Submit for review**. The reviewer can add comments, filter to open comments and request changes with a note. Resolve comments before approval. **Resubmit for review** starts another round on the same saved version. Submit a new draft separately if the drawing changed.
4. Check **Activity** for the selected version. Approval applies only to that version. If another reviewer changed the decision, refresh and check the latest round before acting. Use **Present** to walk through the design. Sharing an approved revision is a separate action.

On a narrow screen, use **History**, **Design** and **Review** to switch sections. Selecting a revision in History opens its design. Escape closes the presentation and returns focus to the button that opened it.

## Manage access and capacity

- In **Team**, compare permissions, choose an invitation role and check the access change before confirming. Invitations default to Viewer. Review access can be granted through a custom role. Existing management and ownership restrictions still apply.
- In **Platform administration**, inspect organization usage against its subscribed plan version. The attention filter flags usage at 80% or more of a finite allowance. Preview the proposed plan against current usage before confirming.
- Filter recent security events by organization, action, time and search text. The CSV contains the filtered results from the recent window of up to 250 events. Use the underlying audit record for a longer investigation.

## Repeat the checks

Run `npm run test:foundation -- --browser --benchmark` with `SOLARCAD_CROSS_BROWSER=1` and the release test images. This uses an isolated stack. The browser checks exercise review rounds, changes to team access, administrator controls, keyboard focus and touch navigation at 390 × 844. In the CAD command menu, use the arrow keys to move, Enter to run a command and Escape to close.

The scale test records opening, editing and navigating drawings through 5,000 panels, including review list and saved revision timings. Compare runs on the same hardware. Automated checks still need follow-up with pilot users, real input devices and assistive technology. Workflow approval does not certify engineering results.
