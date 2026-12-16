# Phase 13B — Equipment cards and workspace workflows

**Update.** [Phase 13D](phase-13cde.md) adds explicit links between catalog revisions and engineering schedules, including additional equipment categories. The descriptions below document the original 13B behavior.

## Where to start

| Task | Place |
| --- | --- |
| Publish a model for existing and future organizations | [Admin → Equipment](http://localhost:4180/admin/?tab=Equipment) → Add equipment |
| Create equipment for one organization | [Equipment](http://localhost:4180/catalog) → New private model |
| Replace or remove a file | Edit model in Admin or publish a revision on the private model page |
| Review earlier specifications and files | Open the model name, pick Revision or expand Revision files |
| Check drawing references | Open a model and look under Used in drawings |
| Open engineering references | In a drawing, open Electrical Design → Engineering → Equipment |

Both catalogs start in **Cards** view. A product photograph occupies the main area of each card. Select it to enlarge the image or select **Datasheet** to view, page through, zoom or download the PDF. With no image, the card shows a category symbol. Choose **List** for a denser view. Each catalog remembers the view on this browser. Search and manufacturer and type filters work in both views.

All categories have the same file controls. PV modules and inverters retain the existing sizing and drawing checks. Combiners, conductors, DC isolators, AC protection, transformers, batteries, optimizers, mounting structures and other equipment are catalog references. Their optional fields help identify a model. Inspecting a reference leaves engineering inputs unchanged.

## Publishing and revisions

1. Select the type and enter the manufacturer, model and applicable specifications.
2. Drop an image into **Card image**, or use **Upload image**. The form accepts PNG, JPEG or WebP through 10 MiB, with up to 40 megapixels and 16,000 pixels per side. The browser fits the photo within 512 × 512 pixels and saves a JPEG with a white background. The full-resolution original stays on the user's device.
3. Use **Upload PDF** for a datasheet through 10 MiB. The optional **Specification source** is separate. Existing project sheets and site attachments remain available.
4. Review the scope before publishing. A platform operator publishes a shared revision. An authorized workspace editor publishes a private revision. Editing an existing model keeps both files unless the editor chooses **Replace** or **Remove**. **Undo** restores the previous file before publishing.
5. Compare revisions using **Only show differences** for specification values. The revision files section lists each revision's separate attachments. Removing a model hides it from new selection. Restoring it makes it available again. Existing drawing pins and previous revisions keep their files.

New drawing setup previews the selected module and inverter. The designer inspector resolves the exact revisions saved on the drawing. The equipment page lists up to 100 recently updated drawings in the active workspace using this model as the pinned module or inverter, including archived drawings. Free-text schedule entries do not establish a revision link.

From the workspace, Ctrl+K or ⌘+K opens search outside editing fields and dialogs. The project directory shows result counts, supports clearing applied filters and links to the visual designer from its cards. The CAD command shortcut remains local to the designer.

## Implementation and checks

- Migration `0013_equipment_media.sql` adds immutable file storage, revision metadata, read and write policies and private storage metering. A revision and its files are written in a single transaction. An omitted file inherits its predecessor, and an explicit null clears that slot. Only a new upload can create an asset ID.
- The default request cap stays at 4 MiB. The platform management and catalog publish endpoints allow up to 16 MiB to cover a base64 PDF and thumbnail. The API restricts file type and bytes, checks signatures and image dimensions, and verifies a SHA-256 digest before serving a file. The stored thumbnail limit is 384 KiB. Catalog responses and audit history exclude file bodies.
- Reference downloads require a session with access. Shared files are readable across organizations. Private files are scoped to their organization. PDFs render in the app using the existing PDF viewer. Signature checks do not establish a document's authenticity or provide malware scanning. Retained historical private files count toward storage.
- Run `npm run build`, `npm run api:generate`, `npm test` and `node scripts/phase2-test.mjs --browser` on a development machine with the project prerequisites. The disposable suite covers new-account access, tenant isolation, invalid files, revision history, removal, previews, card and list browsing, and narrow screens.

This phase covers the equipment and connected workspace workflows. Full interface parity and production deployment remain separate review items.
