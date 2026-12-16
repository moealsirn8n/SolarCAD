# SolarCAD workspace and projects

## 15B.1 · Designer controls

Use the [designer guide](phase-15b.md) for the compact toolbar, contextual controls and full ribbon. The overflow menu is available when commands move out of the current context or screen width.

## 15B.2 · Workspace and admin

The spacing icon in the top bar switches between comfortable and compact spacing. Its pressed state means compact. The choice is saved in this browser per account, organization, workspace and portal. The workspace sidebar remembers its collapsed state. Use Tab to reach the skip link or Ctrl+K to open workspace search. On a phone, open the navigation menu to switch sections. Escape closes the menu and returns focus to its trigger.

Both the development server and the built web app use the administration entry at `/admin` and `/admin/`. Operator permissions are unchanged.

## 15B.3 · Portfolio and alternatives

- **Dashboard** shows the number of active projects with a designated drawing and the total DC capacity of those drawings. The project list uses the latest active drawing as a fallback when no designation exists.
- **Projects** offers filters for missing drawings, pending design choices, selected designs and multiple designs. The multiple-design filter can include projects from other groups. Sort by creation order, name, target date, capacity or drawing count. Use **Filters & view** on phones. The table and card setting is saved for this workspace.
- **Duplicate** in a project's actions opens the copy form. You can also choose **Duplicate project** on the overview. Adjust the suggested reference, link the existing client if appropriate, then choose sites, drawings and site plans. **Sites only** clears drawings and plans. **All site content** selects every site, active drawing and site plan. Excluding a site removes its drawings from the copy. Review the counts and choose **Create duplicate**. The new project starts as a draft. Shares, approvals, assignments, history and simulation results stay with the source.
- **Design alternatives** lets editors create independent drawings at the same site. Select two to four designs. The baseline determines comparison differences independently of the project design. Simulation results must match the current drawing version. Check for mismatched simulation inputs before comparing energy.
- **Set as project design** chooses the drawing counted in the dashboard. Archiving it removes that designation and revokes sharing links. Restoring it requires a new designation and new links when needed.

The full release suite exercises tenant permissions, project copy rollback, drawing independence, setup and recovery. The browser checks in `ribbon.spec.ts`, `management.spec.ts` and `options.spec.ts` exercise these three changes against disposable projects.
