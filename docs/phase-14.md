# Phase 14 · Integration and local release

On 16 December 2026 the local installation was upgraded to `phase14-rc2`. Open [System health](http://localhost:4180/admin/?tab=System%20health) as a platform operator. The release panel shows the build identifier, API version, expected schema and number of applied migrations. The local build uses API 1.0 and `0015_release_diagnostics`, the sixteenth migration. The build identifier is supplied when the API image is built.

## Start from a clean copy

Use Node 22.22, npm and Docker Compose v2 with Linux containers. In the SolarCAD root run the following commands. Ports 4180–4182 must be available for the default installation. Use a separate project name and unused loopback ports if another copy is running.

```sh
npm ci
npm run setup
npm run build
docker compose --profile queue up --build -d --wait
```

Setup creates or extends `.env`. Keep existing credentials for an existing volume. The build creates reference sheets and a sample drawing. The database creates random example equipment IDs. The first registration creates an organization and a workspace. Use [local mail](http://localhost:4182) to verify the email. Keep Mailpit and local test credentials on the development host. See [setup and service details](../README.md).

## Walk through an approved design

1. In [Projects](http://localhost:4180/projects) create a project with a client and a site. Under Sites open the site, edit its coordinates and set the time zone. The release scenario uses 25.2, 55.27 and `Asia/Dubai`.
2. Start an example layout with the reference 1 × 2 m module and two-input inverter. Open Electrical Design, select String 1, delete it, create a nine-module string and drag it to the first free MPPT. Save the drawing.
3. Under Revisions submit the saved version for review and approve it with an authorized account. Under Analysis check the site, time zone and weather inputs, then run a simulation. Missing time zones now appear beside the field before submission.
4. Under Exports choose the approved revision, generate a JSON design archive and download it. The browser test verifies the archive against the saved layout and the job checksum. It submits the same simulation inputs through the API and compares the entire result.

### API equivalent

Use the [interactive API](http://localhost:4180/api/v1/docs), [checked-in OpenAPI](../apps/api/openapi.json) and the [executable API scenario](../scripts/release/workflow.mjs). All paths below follow `/api/v1`. Send JSON, carry cookies between requests and generate fresh UUIDs for new resources. The scenario uses a separate organization, a private module with a thumbnail, a survey attachment and a twelve-module array. It also leaves a later draft open for recovery testing.

| Method and path | Request or verification |
| --- | --- |
| `POST auth/register`, `auth/verify`, `auth/login` | Register with email, password, name, organization and kind. Verify the code from local mail and sign in. |
| `PUT projects/{id}`, `locations/{id}` | Send version zero and data. Include the project UUID for the site. Read the workspace through `GET projects`. |
| `GET catalog`, `PUT catalog/{id}`, `PUT files/{id}` | Read ratings, create the private model and attach the site plan. Reference the returned model versions. |
| `PUT drawings/{id}` | Send version zero, `revision: true` and the wired drawing. Read the stored version and normalized drawing before continuing. |
| `POST drawings/{id}/revisions` | Submit `In review`, then `Approved` against the same version. |
| `PUT drawings/{id}/analysis/{run}` | Supply name, version, coordinates, time zone, model settings and twelve monthly weather entries in `inputs`. The fixture uses synthetic weather. |
| `PUT drawings/{id}/exports` | Supply version, format `json`, sheets and the study ID. Poll `GET` on the same path until ready. |
| `POST drawings/{id}/exports/{job}/link` | Send an empty object, download with the same session and compare SHA-256, revision, layout, study and attachment references. |

## Automated checks

```powershell
npm test
npm run api:generate
npm run test:release
npx playwright install chromium firefox webkit
npm run test:smoke
$env:SOLARCAD_IMAGES = 'sc14-candidate'
$env:SOLARCAD_BUILD_ID = 'local-candidate'
npm run release:build
$env:SOLARCAD_TEST_IMAGES = $env:SOLARCAD_IMAGES
$env:SOLARCAD_CROSS_BROWSER = '1'
npm run test:foundation -- --browser --benchmark
```

Use a unique candidate prefix for each build you want to keep. `release:build` generates four local images. The migrator uses the same image as the API. The foundation suite creates a random Compose project, ephemeral credentials, an empty volume, isolated accounts and ephemeral loopback ports. It exercises the chosen images. Omit `SOLARCAD_TEST_IMAGES` to build from source. The database fault and migration drift tests operate only on disposable stacks.

For upgrade testing, build the prior compatible SolarCAD source from a separate directory with `node scripts/setup.mjs` and `docker compose -p sc14-previous build api web exporter worker`. Return to the candidate directory, set `$env:SOLARCAD_PREVIOUS_IMAGES = 'sc14-previous'` and run `npm run release:rehearse`. Keep the image prefixes distinct. The run uses fresh test credentials and two isolated stacks, preserves the original job through a backup, changes the application and workers in both directions, and writes `.local/release-evidence.json`. The synthetic dump stays under `.local/drills`.

The [workflow](../.github/workflows/phase-1.yml) checks pushes and pull requests, builds candidate images, deploys them in disposable staging and runs the suite. The manual release job takes a trusted compatible prior Git ref and also exercises rollback. Its job summary records recovery evidence. No workflow publishes customer data, pushes images or deploys production.

## Backup and recovery

Run from the application folder with the intended Compose project. The default source is `solarcad`. Set `COMPOSE_PROJECT_NAME` explicitly for other sources. Run on a trusted host with restricted local storage.

```powershell
npm run release:backup
$env:SOLARCAD_IMAGES = 'sc14-rc2'
npm run release:verify -- .local/backups/NAME.dump
npm run release:restore -- .local/backups/NAME.dump
```

Replace `NAME.dump` with the path printed by the backup job and select the available candidate image prefix. Use `verify` for regular checks. Use `restore` only to retain a recovery volume.

- **Backup** streams one consistent PostgreSQL custom archive to a new file and records its byte count, start time and SHA-256 in a sibling JSON file. Schedule the job with the site's scheduler and alert on nonzero exit. Back up before each upgrade and at the interval required by the owner's recovery point objective. Encrypt both files off host under a retention policy approved by the owner. Keep a trusted copy of the manifest separately. A checksum alone cannot authenticate an untrusted archive.
- **Scope** includes the PostgreSQL-backed project plans, equipment media, saved studies, export payloads, revision history and durable job state. Browser-only edits, Redis previews, transient queue tasks, mail, Docker images, database-wide role credentials and `.env` are outside the archive. Escrow credentials separately, especially the original `AUTH_SECRET` for MFA. Keep the release image set and matching migration source.
- **Verify** validates the manifest before opening a fresh database, restores in a transaction, runs migrations twice and compares row digests. It checks latest drawings, diagram snapshots, catalog pins including legacy IDs, private media ownership, attachment bytes and denied unscoped reads. It removes its temporary volume. Use this procedure on Phase 13G or Phase 14 archives. Earlier schema sets need their corresponding upgrade path first.
- **Restore** performs the same checks with the recovery environment's database credentials. It shuts down the isolated project and retains its newly named volume. It prints a `solarcad-recovery-…` project name. Record this identifier. Neither mode replaces the source volume. Restore only trusted archives.
- **Reopen** in the recovery environment with the correct credentials and unused ports. Set `$env:COMPOSE_PROJECT_NAME` to the printed recovery name. Use `docker compose -f compose.yaml -f compose.release.yaml --profile queue up -d --no-build --pull never --wait`. Check role access, project history, MFA, the latest approved archive and queue state. Keep external deliveries disabled until cutover. Prevent concurrent writes to two copies. Clear the recovery project override before managing the original stack.

## Upgrade and rollback

Drain active work, take a fresh backup and verify it. Record the old image identities. This release adds a read-only ledger function and retains the prior data format. The verified rollback target is the pre-Phase-14 SolarCAD application. A different prior version needs its own rehearsal.

For the existing local project with PostgreSQL, Redis and mail already healthy, run each command separately. Stop on a failure.

```powershell
$env:SOLARCAD_IMAGES = 'sc14-rc2'
$release = @('compose','-p','solarcad','-f','compose.yaml','-f','compose.release.yaml','--profile','queue')
docker @release up --no-deps --no-build --pull never --force-recreate --exit-code-from migrate migrate
docker @release up -d --no-deps --no-build --pull never --force-recreate --wait api worker exporter
docker @release up -d --no-deps --no-build --pull never --force-recreate --wait web
docker @release ps
```

Check `GET health/ready` and `GET health/release` using `x-readiness-token` from the protected environment. Keep the token out of logs and browser code. An unauthenticated request returns 403. A changed ledger blocks migration and readiness. Compare the deployment source and database history before taking any corrective action. Never edit applied migrations to force acceptance.

For a compatible application rollback, stop the web, API, worker and exporter, select the verified previous image prefix, then repeat only the last three commands. Keep the database running. Skip the prior migrator. Validate the recovered export and approved revision before accepting writes. If the old application cannot read the new schema, restore a verified archive in a separate project and reconcile later writes before cutover. Avoid volume deletion during incident recovery.

## Local evidence and remaining release decisions

| Check | Result on 16 December 2026 |
| --- | --- |
| Clean install | Setup, production build, 26 Vitest checks and five Jest contract checks passed. Regenerated OpenAPI and TypeScript files matched. |
| Browser and integration | 47 Playwright tests passed. Chromium ran the full workflow. Firefox and WebKit ran keyboard and touch checks with a 390 px navigation view. Service outage, isolation, role, billing sandbox, export and migration failure tests passed. |
| Current data | A pre-upgrade recovery took 12.94 seconds. Verification started 0.70 seconds after the backup began. Hashes before and after the local deployment matched for 88 drawings, 91 versions and six SLD revisions. A post-upgrade restore passed in 9.87 seconds. |
| Populated staging simulation | Service recovery including startup and archive verification took 23.65 seconds from a snapshot 0.34 seconds old. The approved export, active draft, private thumbnail, study and plan survived rollback and forward deployment. |
| Dense 2D sample | At 5,000 modules the local p95 was 176 ms for save, 548 ms for opening the page and 841 ms for JSON export. Pan and drag frame intervals were 16.8 and 33.4 ms at p95. See [measurement limits](phase-13.md). |

These timings describe short local runs. Snapshot age is a measured recovery point for the drill. It does not guarantee a recovery objective or a backup schedule. The lazy 3D bundle still triggers Vite's 500 kB size warning. The local build showed no blocking failure in the scenarios above.

Before production, the owner still needs to review workflow parity, calculation assumptions and limits, severity-ranked open issues, accessibility and physical device coverage, isolation, performance and recovery. Run the hosted manual workflow on the release commit and an approved previous ref. Configure the hosting environment, TLS, secrets, external mail, monitoring, off-host backups and live payment integration separately.
