# 15D · Workspace access review

Run `npm run test:foundation -- --browser` with the candidate images against the disposable Compose stack. The fixtures use test accounts and generated drawings. This review exercises the boundaries below, following [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html). It does not constitute an independent security audit.

| Identity | Expected access and retest |
| --- | --- |
| Workspace owner | Save records, upload plans and equipment files, manage permissions, approve and publish a saved version. A signed file URL stops working after a workspace switch. |
| Designer (engineer) | Save and submit a revision, respect another editor's lock. No approval through the standard Designer role. |
| Reviewer | Review, comment and decide on a submitted version. Cannot edit the drawing or revoke a presentation. |
| Viewer | Read member drawings and obtain a personal link for workspace files. Cannot reuse the owner's link, upload, delete, save a change or modify an estimate. |
| Restricted manager | Grant only permitted roles. Cannot replace or cancel an invitation for a role beyond the manager's authority. |
| Operator | Manage subscription settings and shared models. Operator access alone grants no private drawing, engineering, review or edit access in another organization. |
| Unrelated account | Cannot open another organization's drawing, project history, revisions, file links, private model or thumbnail. Organization-wide equipment remains available across its workspaces. |
| Presentation guest | Only the sanitized, version-specific presentation is returned. A suspended organization, revoked link or expired link returns unavailable. |

## Findings and regression checks

- Team role changes and invitations now check review rights as well as edit and management rights. The server checks the invitation sender again at acceptance, serializes against changes and rejects disabled senders and suspended organizations. Exercise the restricted manager cases in [collaboration.mjs](../tests/integration/collaboration.mjs).
- Public presentations previously checked only the link itself. Migration 0016 checks the organization's current suspension state at each open. Reactivation restores an otherwise valid link. Revocation remains permanent. The fixture checks the complete response field list.
- [Identity tests](../tests/integration/identity.mjs) exercise signed uploads across accounts and workspaces. [Platform tests](../tests/integration/platform.mjs) separate operator duties from project membership.

Run the migrations before serving a candidate. Include provider configuration, deployment boundaries and an external security review in a later production assessment.
